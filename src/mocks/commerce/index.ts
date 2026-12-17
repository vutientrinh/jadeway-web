import { financeHandlers, ledger, release } from "./finance";
import Big from "big.js";
import { http, HttpResponse } from "msw";
import type {
  CheckoutRequest,
  CheckoutResult,
  OrderSummary,
  OrderAction,
  OnboardingStep,
  PaymentIntent,
  ProductDetail,
  ProductWrite,
  SellerOrderDetail,
  SellerOrderStatus,
  SellerOrderTab,
  ShopperNotification,
  ShopperOrderTab,
} from "../../features/commerce/types";
import { UPLOAD_LIMITS } from "../../lib/uploads";
import { slugify } from "./catalog-content";
import { getDB, saveDB } from "./db";
import { identity, bankingData } from "./auth";
import { SELLER_USER_IDS } from "./seed";
import { paymentPort } from "./paymentPort";
import { campaigns } from "./campaigns";
import {
  checkAttach,
  isUploadRef,
  markAttached,
  mockFileUrl,
  resolveProductImages,
  resolveProductVideo,
  storedFile,
  onboardingView,
  uploadHandlers,
} from "./uploads";
import {
  OPEN_STATUSES,
  RETURN_WINDOW_DAYS,
  deliveredAt,
  isReturnable,
  returnGuards,
  returnHandlers,
  returnNotifications,
  sweepReturns,
  type StoredOrder,
} from "./returns";
const API = new URL("/api", location.origin).href;
const path = (value: string) => `${API}${value}`;
const id = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const money = (value: Big.BigSource) => new Big(value).toFixed(0);
/** Readable slug from the name; a number is appended when it is already taken. */
function uniqueSlug(taken: string[], name: string) {
  const base = slugify(name) || "product";
  let slug = base;
  for (let n = 2; taken.includes(slug); n++) slug = `${base}-${n}`;
  return slug;
}
const bad = (status: number, detail: string) =>
  HttpResponse.json(
    {
      status,
      title: status === 404 ? "Not Found" : "Invalid request",
      detail,
      fieldErrors:
        status === 422 ? [{ field: "request", message: detail }] : [],
    },
    { status },
  );
const body = async <T>(request: Request) => (await request.json()) as T;
const page = <T>(items: T[], url: URL) => {
  const p = Math.max(0, Number(url.searchParams.get("page")) || 0);
  const size = Math.min(
    100,
    Math.max(1, Number(url.searchParams.get("size")) || 20),
  );
  return {
    content: items.slice(p * size, (p + 1) * size),
    page: p,
    size,
    totalElements: items.length,
    totalPages: Math.ceil(items.length / size),
  };
};
const catalogProduct = (product: ProductDetail) => ({
  ...product,
  variantCount: product.variants.length,
  inStock: product.variants.some((variant) => variant.stock > 0),
});
const shopperTabs: Record<ShopperOrderTab, SellerOrderStatus[]> = {
  TO_PAY: ["PENDING_PAYMENT"],
  TO_SHIP: ["PAID", "CONFIRMED", "PACKED"],
  SHIPPING: ["SHIPPED"],
  TO_RECEIVE: ["SHIPPED"],
  DELIVERED: ["DELIVERED", "COMPLETED"],
  TO_CONFIRM: ["DELIVERED"],
  RETURNS: ["RETURN_REQUESTED", "RETURNED", "REFUNDED"],
  CANCELLED: ["CANCELLED"],
};
const sellerTabs: Record<SellerOrderTab, SellerOrderStatus[]> = {
  TO_CONFIRM: ["PAID"],
  TO_PACK: ["CONFIRMED"],
  READY_TO_SHIP: ["PACKED"],
  SHIPPING: ["SHIPPED"],
  DELIVERED: ["DELIVERED", "COMPLETED"],
  CANCELLED: ["CANCELLED"],
  RETURNS: ["RETURN_REQUESTED", "RETURNED", "REFUNDED"],
};
function actions(status: SellerOrderStatus): OrderAction[] {
  if (status === "PENDING_PAYMENT") return ["PAY", "CANCEL"];
  if (["PAID", "CONFIRMED", "PACKED"].includes(status)) return ["CANCEL"];
  if (status === "SHIPPED") return ["TRACK"];
  if (status === "DELIVERED") return ["CONFIRM_RECEIVED", "TRACK"];
  return [];
}
/** Shopper view of a stored order: RETURN only while returnable, plus the latest return id. */
function shopperView<T extends StoredOrder>(order: T): T {
  const returns = (getDB().returns ?? []).filter((r) => r.orderId === order.id);
  const latest = returns.sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  )[0];
  const open = order.actions.filter(
    (a) =>
      a !== "RETURN" &&
      !(a === "CONFIRM_RECEIVED" && order.receivedConfirmedAt),
  );
  const withReturn: OrderAction[] =
    order.status === "DELIVERED" && isReturnable(order)
      ? [...open, "RETURN"]
      : open;
  const delivered =
    order.status === "DELIVERED" ? deliveredAt(order) : undefined;
  return {
    ...order,
    actions: withReturn,
    ...(order.status === "DELIVERED" && order.receivedConfirmedAt
      ? {
          completesAt: new Date(
            (delivered ?? Date.parse(order.receivedConfirmedAt)) +
              RETURN_WINDOW_DAYS * 86400000,
          ).toISOString(),
        }
      : {}),
    ...(latest ? { returnId: latest.id } : {}),
  };
}
function transition(
  order: SellerOrderDetail,
  status: SellerOrderStatus,
  note?: string,
) {
  order.status = status;
  order.actions = actions(status);
  order.timeline.push({ status, at: now(), ...(note ? { note } : {}) });
}
export function cancelOrder(order: SellerOrderDetail, note?: string) {
  if (order.status === "CANCELLED") return;
  transition(order, "CANCELLED", note);
  const variants = getDB().products.flatMap((p) => p.variants);
  for (const item of order.items) {
    const variant = variants.find(
      (v) => v.id === (item as typeof item & { variantId: string }).variantId,
    );
    if (variant) variant.stock += item.quantity;
  }
}

async function cancelPaidOrder(order: StoredOrder, reason: string) {
  const refund = await paymentPort.refund(order.ownerId, order.total, {
    sellerOrderId: order.id,
  });
  if (!refund.ok) return bad(409, "The refund failed: " + refund.reason);
  if (order.status === "CANCELLED") return bad(409, "Order already cancelled");
  order.money.escrowStatus = "REFUNDED";
  cancelOrder(order, reason + ". Payment refunded to the shopper's wallet.");
}

export function settle(
  intent: PaymentIntent,
  status: "SUCCEEDED" | "FAILED" | "EXPIRED" | "CANCELLED",
  reason?: string,
) {
  const releasesStock = status === "EXPIRED" || status === "CANCELLED";
  if (
    !["CREATED", "PROCESSING", "REQUIRES_ACTION"].includes(intent.status) &&
    !(releasesStock && intent.status === "FAILED")
  )
    return false;
  intent.status = status;
  if (reason) intent.failureReason = reason;
  for (const order of getDB().orders) {
    if (
      order.payment.intentId !== intent.id ||
      order.status !== "PENDING_PAYMENT"
    )
      continue;
    order.payment.status = status;
    if (status === "SUCCEEDED") {
      order.payment.paidAt = now();
      transition(order, "PAID");
    } else if (releasesStock) {
      cancelOrder(order, reason);
    }
  }
  saveDB();
  return true;
}
/**
 * Listing review mode. `localStorage["payment-mock-review"]` ("manual" | "auto") wins, then
 * `VITE_MOCK_REVIEW`; the default is auto (tests and quick demos). `.env.development` sets manual.
 */
function manualReview() {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem("payment-mock-review");
  } catch {
    /* no storage */
  }
  return (stored ?? import.meta.env.VITE_MOCK_REVIEW) === "manual";
}
function expire() {
  let changed = false;
  for (const product of getDB().products) {
    const review = product as ProductDetail & { reviewAt?: string };
    if (
      product.status === "PENDING_REVIEW" &&
      review.reviewAt &&
      Date.parse(review.reviewAt) <= Date.now()
    ) {
      product.status = "LIVE";
      delete review.reviewAt;
      changed = true;
    }
  }
  for (const order of getDB().orders) {
    const shipped = [...order.timeline]
      .reverse()
      .find((event) => event.status === "SHIPPED");
    if (
      order.status === "SHIPPED" &&
      shipped &&
      Date.parse(shipped.at) + 20000 <= Date.now()
    ) {
      // The DELIVERED status entry in the timeline is the single "Delivered" record.
      transition(order, "DELIVERED");
      changed = true;
    }
  }
  if (changed) saveDB();
  const pendingIntentIds = new Set(
    getDB()
      .orders.filter((order) => order.status === "PENDING_PAYMENT")
      .map((order) => order.payment.intentId),
  );
  for (const intent of getDB().intents) {
    if (
      pendingIntentIds.has(intent.id) &&
      Date.parse(intent.expiresAt) <= Date.now()
    )
      settle(intent, "EXPIRED", "Reservation expired");
  }
  // Earlier mock versions could cancel an intent without releasing every order.
  for (const order of getDB().orders) {
    if (order.status !== "PENDING_PAYMENT") continue;
    const intent = getDB().intents.find((i) => i.id === order.payment.intentId);
    if (intent?.status === "CANCELLED" || intent?.status === "EXPIRED") {
      order.payment.status = intent.status;
      cancelOrder(order, intent.failureReason);
      saveDB();
    }
  }
}
function cart(ownerId: string) {
  const db = getDB();
  const groups = db.sellers
    .map((seller) => ({
      seller,
      items: db.cart
        .filter(
          (i) =>
            i.ownerId === ownerId &&
            db.products.some(
              (p) => p.seller.id === seller.id && p.slug === i.productSlug,
            ),
        )
        .map((item) => {
          const product = db.products.find((p) => p.slug === item.productSlug);
          const variant = product?.variants.find(
            (v) => v.id === item.variantId,
          );
          return {
            ...item,
            stock: variant?.stock ?? 0,
            maxQuantity: variant?.stock ?? 0,
            available: !!variant && product?.status === "LIVE",
          };
        }),
    }))
    .filter((g) => g.items.length);
  const selected = groups.flatMap((g) => g.items).filter((i) => i.selected);
  return {
    groups,
    selectedCount: selected.reduce((sum, i) => sum + i.quantity, 0),
    selectedSubtotal: selected
      .reduce(
        (sum, i) => sum.plus(new Big(i.unitPrice).times(i.quantity)),
        new Big(0),
      )
      .toFixed(0),
  };
}
function quote(
  ownerId: string,
  ids: string[],
  shipping: Record<string, string> = {},
) {
  const groups = cart(ownerId)
    .groups.map((group) => {
      const items = group.items.filter((i) => ids.includes(i.id));
      const subtotal = items.reduce(
        (sum, i) => sum.plus(new Big(i.unitPrice).times(i.quantity)),
        new Big(0),
      );
      const shippingOptions = [
        { id: "standard", name: "Standard", fee: "25000", etaDays: 3 },
        { id: "express", name: "Express", fee: "40000", etaDays: 1 },
      ];
      const selectedShippingOptionId = shipping[group.seller.id] ?? "standard";
      const shippingFee =
        shippingOptions.find((o) => o.id === selectedShippingOptionId)?.fee ??
        "25000";
      return {
        ...group,
        items,
        subtotal: money(subtotal),
        shippingOptions,
        selectedShippingOptionId,
        shippingFee,
      };
    })
    .filter((g) => g.items.length);
  const itemsTotal = groups.reduce((s, g) => s.plus(g.subtotal), new Big(0));
  const shippingTotal = groups.reduce(
    (s, g) => s.plus(g.shippingFee),
    new Big(0),
  );
  return {
    groups,
    itemsTotal: money(itemsTotal),
    shippingTotal: money(shippingTotal),
    discount: "0",
    total: money(itemsTotal.plus(shippingTotal)),
    walletAvailable: "0",
    warnings: [] as string[],
  };
}
const normalized = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
const validProduct = (input: ProductWrite) =>
  typeof input.name === "string" &&
  !!input.name.trim() &&
  Array.isArray(input.images) &&
  Array.isArray(input.attributes) &&
  Array.isArray(input.options) &&
  Array.isArray(input.variants) &&
  input.variants.length > 0 &&
  input.variants.every(
    (v) =>
      typeof v.sku === "string" &&
      !!v.sku.trim() &&
      /^\d+$/.test(v.price) &&
      new Big(v.price).gt(0) &&
      (v.compareAtPrice === undefined || /^\d+$/.test(v.compareAtPrice)) &&
      Number.isInteger(v.stock) &&
      v.stock >= 0 &&
      Number.isInteger(v.weightGrams) &&
      v.weightGrams > 0,
  );
const owner = (request: Request) => identity(request)!;
const sellerId = (request: Request) =>
  getDB().sellers[
    SELLER_USER_IDS.indexOf(
      owner(request).id as (typeof SELLER_USER_IDS)[number],
    )
  ]?.id;
function sellerOrderView(stored: StoredOrder) {
  const { ownerId: _owner, ...order } = stored;
  void _owner;
  return {
    ...order,
    shippingAddress: {
      ...order.shippingAddress,
      phone: order.buyer.maskedPhone,
    },
  };
}
const belongs = (
  request: Request,
  order: SellerOrderDetail & { ownerId: string },
) =>
  order.ownerId === owner(request).id ||
  order.ownerId === `phone:${owner(request).phone}`;
const guard =
  (kind: "shopper" | "seller") =>
  ({ request }: { request: Request }) => {
    const user = identity(request);
    if (!user) return bad(401, "Authentication required");
    if (
      kind === "shopper"
        ? !user.roles.includes("SHOPPER")
        : !user.roles.some(
            (r) => r === "SELLER_OWNER" || r === "SELLER_STAFF",
          ) ||
          !SELLER_USER_IDS.includes(user.id as (typeof SELLER_USER_IDS)[number])
    )
      return bad(403, "Forbidden");
  };
type TopUpEvent = {
  id: string;
  owner: string;
  status: "PENDING" | "COMPLETED" | "FAILED" | "EXPIRED";
  createdAt?: string;
};
function topUpsFor(userId: string): TopUpEvent[] {
  try {
    const stored = localStorage.getItem("payment-banking-mock-v3");
    if (!stored) return [];
    const parsed = JSON.parse(stored) as { topups?: TopUpEvent[] };
    return (parsed.topups ?? []).filter((topUp) => topUp.owner === userId);
  } catch {
    return [];
  }
}
function requestNotificationsFor(userId: string): ShopperNotification[] {
  try {
    const stored = localStorage.getItem("payment-banking-mock-v3");
    if (!stored) return [];
    const parsed = JSON.parse(stored) as {
      users?: { id: string; fullName: string }[];
      requests?: {
        id: string;
        requesterId: string;
        payerId: string;
        amount: string;
        status: string;
        createdAt: string;
      }[];
    };
    return (parsed.requests ?? [])
      .filter((r) => r.payerId === userId)
      .map((r): ShopperNotification => {
        const id = `request-${r.id}`;
        const name =
          parsed.users?.find((u) => u.id === r.requesterId)?.fullName ??
          "Someone";
        return {
          id,
          kind: "WALLET",
          title: "Money request",
          body: `${name} asked you for ${r.amount} VND.`,
          href: "/wallet/request",
          createdAt: r.createdAt,
          readAt: getDB().notificationReadAt?.[id] ?? null,
        };
      });
  } catch {
    return [];
  }
}
function notificationsFor(request: Request): ShopperNotification[] {
  const db = getDB();
  db.notificationReadAt ??= {};
  const user = owner(request);
  const orderNotifications = db.orders
    .filter((order) => belongs(request, order))
    .map((order): ShopperNotification => {
      const refunded = ["REFUNDED", "RETURNED"].includes(order.status);
      const paymentNeeded = order.status === "PENDING_PAYMENT";
      const kind = refunded || paymentNeeded ? "PAYMENT" : "ORDER";
      const title = refunded
        ? "Refund processed"
        : paymentNeeded
          ? "Payment needed"
          : `Order ${order.status.toLowerCase().replaceAll("_", " ")}`;
      const id = `order-${order.id}-${order.status.toLowerCase()}`;
      return {
        id,
        kind,
        title,
        body: refunded
          ? `A refund for order ${order.orderNumber} has been processed.`
          : paymentNeeded
            ? `Complete payment for order ${order.orderNumber}.`
            : `Order ${order.orderNumber} is ${order.status.toLowerCase().replaceAll("_", " ")}.`,
        href: `/me/orders/${order.id}`,
        createdAt: order.timeline.at(-1)?.at ?? order.createdAt,
        readAt: db.notificationReadAt[id] ?? null,
      };
    });
  const topUpNotifications = topUpsFor(user.id).map(
    (topUp): ShopperNotification => {
      const id = `topup-${topUp.id}-${topUp.status.toLowerCase()}`;
      return {
        id,
        kind: "WALLET",
        title: `Wallet top-up ${topUp.status.toLowerCase()}`,
        body: `Your wallet top-up is ${topUp.status.toLowerCase()}.`,
        href: "/wallet/statement",
        createdAt: topUp.createdAt ?? new Date(0).toISOString(),
        readAt: db.notificationReadAt[id] ?? null,
      };
    },
  );
  const returnItems = returnNotifications(
    (r) => belongs(request, { ownerId: r.ownerId } as StoredOrder),
    db.notificationReadAt,
  );
  return [
    ...orderNotifications,
    ...topUpNotifications,
    ...requestNotificationsFor(user.id),
    ...returnItems,
  ].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}
export const commerceHandlers = [
  ...uploadHandlers,
  http.get(path("/campaigns"), () => HttpResponse.json(campaigns)),
  http.all(path("/cart"), guard("shopper")),
  http.all(path("/cart/*"), guard("shopper")),
  http.all(path("/checkout"), guard("shopper")),
  http.all(path("/checkout/*"), guard("shopper")),
  http.all(path("/payment-intents/*"), guard("shopper")),
  http.all(path("/dev/payment-intents/*"), guard("shopper")),
  http.all(path("/me/orders"), guard("shopper")),
  http.all(path("/me/orders/*"), guard("shopper")),
  ...returnGuards,
  http.all(path("/me/notifications"), guard("shopper")),
  http.all(path("/me/notifications/*"), guard("shopper")),
  http.all(path("/seller/*"), guard("seller")),
  http.all(path("/dev/seller/*"), guard("seller")),
  http.get(path("/catalog/categories"), () => {
    const db = getDB();
    const liveProducts = db.products.filter(
      (product) => product.status === "LIVE",
    );
    return HttpResponse.json(
      db.categories.map((category) => {
        const slugs = new Set([
          category.slug,
          ...db.categories
            .filter((child) => child.parentId === category.id)
            .map((child) => child.slug),
        ]);
        return {
          ...category,
          productCount: liveProducts.filter((product) =>
            slugs.has(product.category.slug),
          ).length,
        };
      }),
    );
  }),
  http.get(path("/catalog/home"), () => {
    expire();
    const db = getDB();
    const products = db.products
      .filter((p) => p.status === "LIVE")
      .map(catalogProduct);
    return HttpResponse.json({
      banners: [],
      deals: products.filter((p) => p.compareAtPrice).slice(0, 8),
      recommended: products.slice(0, 12),
      categories: db.categories,
      returnWindowDays: RETURN_WINDOW_DAYS,
    });
  }),
  http.get(path("/catalog/products"), ({ request }) => {
    expire();
    const u = new URL(request.url);
    let items = getDB().products.filter((p) => p.status === "LIVE");
    const q = u.searchParams.get("q")?.toLowerCase();
    if (q) items = items.filter((p) => p.name.toLowerCase().includes(q));
    const category = u.searchParams.get("category");
    if (category)
      items = items.filter(
        (p) =>
          p.category.slug === category ||
          getDB().categories.some(
            (c) =>
              c.slug === p.category.slug &&
              getDB().categories.some(
                (parent) =>
                  parent.id === c.parentId && parent.slug === category,
              ),
          ),
      );
    const seller = u.searchParams.get("sellerSlug");
    if (seller) items = items.filter((p) => p.seller.slug === seller);
    for (const [param, compare] of [
      ["minPrice", (a: Big, b: string) => a.gte(b)],
      ["maxPrice", (a: Big, b: string) => a.lte(b)],
      ["minRating", (a: Big, b: string) => a.gte(b)],
    ] as const) {
      const value = u.searchParams.get(param);
      if (value && /^\d+(\.\d+)?$/.test(value))
        items = items.filter((p) =>
          compare(new Big(param === "minRating" ? p.rating : p.price), value),
        );
    }
    const sort = u.searchParams.get("sort");
    if (sort === "price_asc" || sort === "price_desc")
      items.sort(
        (a, b) =>
          new Big(a.price).cmp(b.price) * (sort === "price_asc" ? 1 : -1),
      );
    if (sort === "best_selling")
      items.sort((a, b) => b.soldCount - a.soldCount);
    if (sort === "newest") items.reverse();
    return HttpResponse.json(page(items.map(catalogProduct), u));
  }),
  http.get(path("/catalog/products/:slug"), ({ params }) => {
    expire();
    const product = getDB().products.find(
      (p) => p.slug === params.slug && p.status === "LIVE",
    );
    return product
      ? HttpResponse.json({
          ...catalogProduct(product),
          returnWindowDays: RETURN_WINDOW_DAYS,
        })
      : bad(404, "Product not found");
  }),
  http.get(path("/catalog/sellers/:slug"), ({ params }) => {
    const seller = getDB().sellers.find((s) => s.slug === params.slug);
    return seller
      ? HttpResponse.json({
          ...seller,
          description: "Independent marketplace seller",
          logoUrl: "",
          bannerUrl: "",
          productCount: getDB().products.filter(
            (p) => p.seller.id === seller.id && p.status === "LIVE",
          ).length,
          joinedAt: "2026-01-01T00:00:00Z",
          responseRate: "98",
        })
      : bad(404, "Seller not found");
  }),
  http.get(path("/cart"), ({ request }) => {
    expire();
    return HttpResponse.json(cart(owner(request).id));
  }),
  http.post(path("/cart/items"), async ({ request }) => {
    expire();
    const input = await body<{ variantId: string; quantity: number }>(request);
    const product = getDB().products.find(
      (p) =>
        p.status === "LIVE" && p.variants.some((v) => v.id === input.variantId),
    );
    const variant = product?.variants.find((v) => v.id === input.variantId);
    if (!product || !variant) return bad(404, "Variant not found");
    const existing = getDB().cart.find(
      (i) => i.ownerId === owner(request).id && i.variantId === variant.id,
    );
    const quantity = input.quantity + (existing?.quantity ?? 0);
    if (
      !Number.isInteger(input.quantity) ||
      input.quantity < 1 ||
      quantity > variant.stock
    )
      return bad(422, "Quantity exceeds available stock or is invalid");
    if (existing) existing.quantity = quantity;
    else
      getDB().cart.push({
        id: id(),
        ownerId: owner(request).id,
        variantId: variant.id,
        productSlug: product.slug,
        name: product.name,
        variantLabel: Object.values(variant.options).join(" / "),
        imageUrl: product.imageUrl,
        unitPrice: variant.price,
        quantity,
        stock: variant.stock,
        maxQuantity: variant.stock,
        selected: true,
        available: true,
      });
    saveDB();
    return HttpResponse.json(cart(owner(request).id));
  }),
  http.patch(path("/cart/items/:id"), async ({ request, params }) => {
    expire();
    const item = getDB().cart.find(
      (i) => i.id === params.id && i.ownerId === owner(request).id,
    );
    if (!item) return bad(404, "Cart item not found");
    const input = await body<{ quantity?: number; selected?: boolean }>(
      request,
    );
    const variant = getDB()
      .products.flatMap((p) => p.variants)
      .find((v) => v.id === item.variantId);
    if (
      input.quantity !== undefined &&
      (!Number.isInteger(input.quantity) ||
        input.quantity < 1 ||
        input.quantity > (variant?.stock ?? 0))
    )
      return bad(422, "Quantity exceeds available stock or is invalid");
    if (input.quantity !== undefined) item.quantity = input.quantity;
    if (input.selected !== undefined) item.selected = input.selected;
    saveDB();
    return HttpResponse.json(cart(owner(request).id));
  }),
  http.delete(path("/cart/items/:id"), ({ params, request }) => {
    const db = getDB();
    if (
      !db.cart.some(
        (i) => i.id === params.id && i.ownerId === owner(request).id,
      )
    )
      return bad(404, "Cart item not found");
    db.cart = db.cart.filter(
      (i) => i.id !== params.id || i.ownerId !== owner(request).id,
    );
    saveDB();
    return HttpResponse.json(cart(owner(request).id));
  }),
  http.post(path("/checkout/quote"), async ({ request }) => {
    expire();
    const input = await body<{
      cartItemIds: string[];
      shippingOptionIds?: Record<string, string>;
    }>(request);
    const q = quote(
      owner(request).id,
      input.cartItemIds,
      input.shippingOptionIds,
    );
    q.walletAvailable = await paymentPort.available(owner(request).id);
    return HttpResponse.json(q);
  }),
  http.post(path("/checkout"), async ({ request }) => {
    expire();
    const input = await body<CheckoutRequest>(request);
    const db = getDB();
    const rawKey = request.headers.get("Idempotency-Key");
    const key = rawKey ? `${owner(request).id}:checkout:${rawKey}` : null;
    if (!key) return bad(400, "Idempotency-Key is required");
    const serialized = JSON.stringify(input);
    const previous = db.keys[key];
    if (previous)
      return previous.body === serialized
        ? HttpResponse.json(previous.result as CheckoutResult)
        : bad(409, "Idempotency key already used");
    if (
      !input.cartItemIds?.length ||
      new Set(input.cartItemIds).size !== input.cartItemIds.length ||
      !input.addressId ||
      !["WALLET", "VIETQR"].includes(input.paymentMethod)
    )
      return bad(422, "Invalid checkout");
    const q = quote(
      owner(request).id,
      input.cartItemIds,
      input.shippingOptionIds,
    );
    const items = q.groups.flatMap((g) => g.items);
    if (
      items.length !== input.cartItemIds.length ||
      items.some((i) => !i.available || i.quantity > i.maxQuantity) ||
      q.groups.some(
        (g) =>
          !g.shippingOptions.some(
            (o) => o.id === input.shippingOptionIds?.[g.seller.id],
          ),
      )
    )
      return bad(422, "Items or shipping options are unavailable");
    const selectedAddress = bankingData()?.addresses[owner(request).id]?.find(
      (a) => a.id === input.addressId,
    ) ?? {
      recipient: owner(request).fullName,
      phone: owner(request).phone,
      address: "Ho Chi Minh City",
    };
    const parentOrderId = id();
    const orderNumber = `ORD-${new Date().toISOString().slice(2, 10).replaceAll("-", "")}-${String(db.orders.length + 1).padStart(4, "0")}`;
    const intent: PaymentIntent = {
      id: id(),
      parentOrderId,
      orderNumber,
      method: input.paymentMethod,
      status:
        input.paymentMethod === "WALLET" && new Big(q.total).gt(2000000)
          ? "REQUIRES_ACTION"
          : "CREATED",
      amount: q.total,
      expiresAt: new Date(Date.now() + 900000).toISOString(),
      ...(input.paymentMethod === "VIETQR"
        ? {
            reference: orderNumber,
            qrPayload: `MOCK:${orderNumber}:${q.total}`,
          }
        : {}),
      ...(input.paymentMethod === "WALLET" && new Big(q.total).gt(2000000)
        ? { otpRequired: true, otpId: id() }
        : {}),
    };
    db.intents.push(intent);
    const orders = q.groups.map((g, index) => {
      const total = money(new Big(g.subtotal).plus(g.shippingFee));
      const commission = money(new Big(g.subtotal).times("0.05"));
      const vat = money(new Big(commission).times("0.1"));
      const order: SellerOrderDetail & { ownerId: string } = {
        ownerId: owner(request).id,
        id: id(),
        orderNumber: `${orderNumber}-${String.fromCharCode(65 + index)}`,
        parentOrderId,
        paymentIntentId: intent.id,
        seller: g.seller,
        status: "PENDING_PAYMENT",
        itemsPreview: g.items.map(
          ({ name, imageUrl, variantLabel, quantity }) => ({
            name,
            imageUrl,
            variantLabel,
            quantity,
          }),
        ),
        itemCount: g.items.reduce((n, item) => n + item.quantity, 0),
        total,
        createdAt: now(),
        actions: ["PAY", "CANCEL"],
        items: g.items.map((item) => ({
          id: id(),
          variantId: item.variantId,
          name: item.name,
          imageUrl: item.imageUrl,
          variantLabel: item.variantLabel,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          lineTotal: money(new Big(item.unitPrice).times(item.quantity)),
        })),
        shippingAddress: {
          recipient: selectedAddress.recipient,
          phone: selectedAddress.phone,
          address: selectedAddress.address,
        },
        shippingFee: g.shippingFee,
        discount: "0",
        payment: {
          intentId: intent.id,
          method: intent.method,
          status: intent.status,
        },
        timeline: [{ status: "PENDING_PAYMENT", at: now() }],
        buyer: { maskedName: "D*** Shopper", maskedPhone: "090****001" },
        money: {
          gross: g.subtotal,
          commission,
          vatOnCommission: vat,
          net: money(new Big(total).minus(commission).minus(vat)),
          escrowStatus: "PENDING",
        },
      };
      return order;
    });
    for (const item of items) {
      const variant = db.products
        .flatMap((p) => p.variants)
        .find((v) => v.id === item.variantId)!;
      variant.stock -= item.quantity;
    }
    db.orders.push(...orders);
    db.cart = db.cart.filter(
      (i) =>
        i.ownerId !== owner(request).id || !input.cartItemIds.includes(i.id),
    );
    const result = {
      parentOrderId,
      orderNumber,
      sellerOrders: orders.map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        seller: o.seller,
        total: o.total,
      })),
      paymentIntent: intent,
    };
    db.keys[key] = { body: serialized, result };
    saveDB();
    if (intent.method === "WALLET" && intent.status === "CREATED") {
      intent.status = "PROCESSING";
      const result = await paymentPort.charge(
        owner(request).id,
        intent.amount,
        {
          intentId: intent.id,
          parentOrderId,
          orderNumber,
        },
      );
      settle(
        intent,
        result.ok ? "SUCCEEDED" : "FAILED",
        result.ok ? undefined : result.reason,
      );
    }
    saveDB();
    return HttpResponse.json(result);
  }),
  http.get(path("/payment-intents/:id"), ({ params, request }) => {
    expire();
    const intent = getDB().intents.find(
      (i) =>
        i.id === params.id &&
        getDB().orders.some(
          (o) => o.payment.intentId === i.id && belongs(request, o),
        ),
    );
    return intent
      ? HttpResponse.json(intent)
      : bad(404, "Payment intent not found");
  }),
  http.post(
    path("/payment-intents/:id/confirm"),
    async ({ request, params }) => {
      expire();
      const intent = getDB().intents.find(
        (i) =>
          i.id === params.id &&
          getDB().orders.some(
            (o) => o.payment.intentId === i.id && belongs(request, o),
          ),
      );
      if (!intent) return bad(404, "Payment intent not found");
      const input = await body<{ otpId: string; code: string }>(request);
      const key = request.headers.get("Idempotency-Key");
      if (!key) return bad(400, "Idempotency-Key is required");
      const scopedKey = `${owner(request).id}:confirm:${key}`;
      const previous = getDB().keys[scopedKey];
      if (previous)
        return previous.body === JSON.stringify(input)
          ? HttpResponse.json(previous.result as PaymentIntent)
          : bad(409, "Idempotency key already used");
      if (
        intent.status !== "REQUIRES_ACTION" ||
        input.otpId !== intent.otpId ||
        input.code !== "123456"
      )
        return bad(422, "Invalid OTP or payment state");
      const order = getDB().orders.find(
        (o) => o.payment.intentId === intent.id,
      )!;
      intent.status = "PROCESSING";
      getDB().keys[scopedKey] = { body: JSON.stringify(input), result: intent };
      saveDB();
      const result = await paymentPort.charge(
        owner(request).id,
        intent.amount,
        {
          intentId: intent.id,
          parentOrderId: order.parentOrderId,
          orderNumber: intent.orderNumber,
        },
      );
      settle(
        intent,
        result.ok ? "SUCCEEDED" : "FAILED",
        result.ok ? undefined : result.reason,
      );
      getDB().keys[scopedKey] = {
        body: JSON.stringify(input),
        result: { ...intent },
      };
      saveDB();
      return HttpResponse.json(intent);
    },
  ),
  http.post(path("/payment-intents/:id/cancel"), ({ params, request }) => {
    expire();
    const intent = getDB().intents.find(
      (i) =>
        i.id === params.id &&
        getDB().orders.some(
          (o) => o.payment.intentId === i.id && belongs(request, o),
        ),
    );
    if (!intent) return bad(404, "Payment intent not found");
    return settle(intent, "CANCELLED")
      ? HttpResponse.json(intent)
      : bad(409, "Payment is already terminal");
  }),
  http.post(
    path("/dev/payment-intents/:id/simulate"),
    async ({ params, request }) => {
      expire();
      const intent = getDB().intents.find(
        (i) =>
          i.id === params.id &&
          getDB().orders.some(
            (o) => o.payment.intentId === i.id && belongs(request, o),
          ),
      );
      if (!intent) return bad(404, "Payment intent not found");
      const input = await body<{ outcome: "SUCCEEDED" | "FAILED" }>(request);
      if (!["SUCCEEDED", "FAILED"].includes(input.outcome))
        return bad(422, "Invalid outcome");
      return settle(
        intent,
        input.outcome,
        input.outcome === "FAILED" ? "Simulated failure" : undefined,
      )
        ? HttpResponse.json(intent)
        : bad(409, "Payment is already terminal");
    },
  ),
  http.get(path("/me/orders/summary"), ({ request }) => {
    expire();
    const orders = getDB().orders.filter((order) => belongs(request, order));
    const summary: OrderSummary = {
      toPay: orders.filter((order) => order.status === "PENDING_PAYMENT")
        .length,
      toShip: orders.filter((order) =>
        ["PAID", "CONFIRMED", "PACKED"].includes(order.status),
      ).length,
      toReceive: orders.filter((order) => order.status === "SHIPPED").length,
      toConfirm: orders.filter((order) => order.status === "DELIVERED").length,
    };
    return HttpResponse.json(summary);
  }),
  http.get(path("/me/notifications"), ({ request }) => {
    const u = new URL(request.url);
    return HttpResponse.json(page(notificationsFor(request), u));
  }),
  http.get(path("/me/notifications/unread-count"), ({ request }) => {
    const count = notificationsFor(request).filter(
      (item) => !item.readAt,
    ).length;
    return HttpResponse.json({ count });
  }),
  http.post(path("/me/notifications/read"), async ({ request }) => {
    let input: { ids?: unknown; all?: unknown } | null;
    try {
      input = (await request.json()) as {
        ids?: unknown;
        all?: unknown;
      } | null;
    } catch {
      return bad(400, "Invalid notification read request");
    }
    const hasIds = Array.isArray(input?.ids);
    const markAll = input?.all === true;
    if (
      !input ||
      hasIds === markAll ||
      (hasIds &&
        !(input.ids as unknown[]).every(
          (value) => typeof value === "string",
        )) ||
      (!hasIds && !markAll)
    )
      return bad(400, "Provide notification ids or all=true");
    const db = getDB();
    db.notificationReadAt ??= {};
    const available = notificationsFor(request);
    const ids = markAll
      ? available.filter((item) => !item.readAt).map((item) => item.id)
      : (input.ids as string[]).filter((value) =>
          available.some((item) => item.id === value),
        );
    const markedAt = now();
    for (const notificationId of ids)
      db.notificationReadAt[notificationId] ??= markedAt;
    saveDB();
    return new HttpResponse(null, { status: 204 });
  }),
  http.get(path("/me/orders"), ({ request }) => {
    expire();
    sweepReturns();
    const u = new URL(request.url);
    const filter = u.searchParams.get("status") ?? u.searchParams.get("tab");
    if (filter && !Object.hasOwn(shopperTabs, filter))
      return bad(400, "Invalid order status filter");
    const tab = filter as ShopperOrderTab | null;
    const parent = u.searchParams.get("parentOrderId");
    return HttpResponse.json(
      page(
        getDB()
          .orders.filter(
            (o) =>
              belongs(request, o) &&
              (parent === null || o.parentOrderId === parent) &&
              (!tab || shopperTabs[tab]?.includes(o.status)),
          )
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .map(shopperView),
        u,
      ),
    );
  }),
  http.get(path("/me/orders/:id"), ({ params, request }) => {
    expire();
    sweepReturns();
    const order = getDB().orders.find(
      (o) => o.id === params.id && belongs(request, o),
    );
    return order
      ? HttpResponse.json(shopperView(order))
      : bad(404, "Order not found");
  }),
  http.post(path("/me/orders/:id/pay"), async ({ params, request }) => {
    expire();
    const input = await body<{ paymentMethod: "WALLET" | "VIETQR" }>(request);
    const key = request.headers.get("Idempotency-Key");
    if (!key) return bad(400, "Idempotency-Key is required");
    const scopedKey = `${owner(request).id}:pay:${key}`;
    const serialized = JSON.stringify({ parentOrderId: params.id, ...input });
    const previous = getDB().keys[scopedKey];
    if (previous)
      return previous.body === serialized
        ? HttpResponse.json(previous.result as PaymentIntent)
        : bad(409, "Idempotency key already used");
    if (!["WALLET", "VIETQR"].includes(input.paymentMethod))
      return bad(422, "Invalid payment method");
    const orders = getDB().orders.filter(
      (o) => o.parentOrderId === params.id && belongs(request, o),
    );
    if (!orders.length) return bad(404, "Order not found");
    const old = getDB().intents.find(
      (i) => i.id === orders[0].payment.intentId,
    );
    if (
      !old ||
      orders.some((o) => o.status !== "PENDING_PAYMENT") ||
      Date.parse(old.expiresAt) <= Date.now() ||
      old.status !== "FAILED"
    )
      return bad(409, "Payment cannot be retried");
    const amount = orders
      .reduce((sum, order) => sum.plus(order.total), new Big(0))
      .toFixed(0);
    const requiresOtp =
      input.paymentMethod === "WALLET" && new Big(amount).gt(2000000);
    const intent: PaymentIntent = {
      id: id(),
      parentOrderId: orders[0].parentOrderId,
      orderNumber: old.orderNumber,
      method: input.paymentMethod,
      status: requiresOtp ? "REQUIRES_ACTION" : "CREATED",
      amount,
      expiresAt: old.expiresAt,
      ...(requiresOtp ? { otpRequired: true, otpId: id() } : {}),
      ...(input.paymentMethod === "VIETQR"
        ? {
            reference: old.orderNumber,
            qrPayload: `MOCK:${old.orderNumber}:${amount}`,
          }
        : {}),
    };
    getDB().intents.push(intent);
    for (const order of orders) {
      order.paymentIntentId = intent.id;
      order.payment = {
        intentId: intent.id,
        method: intent.method,
        status: intent.status,
      };
    }
    getDB().keys[scopedKey] = { body: serialized, result: intent };
    saveDB();
    if (intent.method === "WALLET" && !requiresOtp) {
      intent.status = "PROCESSING";
      const result = await paymentPort.charge(owner(request).id, amount, {
        intentId: intent.id,
        parentOrderId: intent.parentOrderId,
        orderNumber: intent.orderNumber,
      });
      settle(
        intent,
        result.ok ? "SUCCEEDED" : "FAILED",
        result.ok ? undefined : result.reason,
      );
    }
    return HttpResponse.json(intent);
  }),
  http.post(path("/me/orders/:id/:action"), async ({ params, request }) => {
    expire();
    const order = getDB().orders.find(
      (o) => o.id === params.id && belongs(request, o),
    );
    if (!order) return bad(404, "Order not found");
    if (params.action === "cancel") {
      const input = await body<{ reason?: string }>(request);
      const reason = input.reason?.trim();
      if (!reason) return bad(422, "Reason required");
      if (order.status === "PENDING_PAYMENT") {
        const intent = getDB().intents.find(
          (i) => i.id === order.payment.intentId,
        );
        if (!intent || !settle(intent, "CANCELLED", reason))
          return bad(409, "Payment cannot be cancelled");
      } else if (["PAID", "CONFIRMED", "PACKED"].includes(order.status)) {
        const error = await cancelPaidOrder(order, reason);
        if (error) return error;
      } else return bad(409, "Action is not valid for this order");
    } else if (
      params.action === "confirm-received" &&
      order.status === "DELIVERED"
    ) {
      // G12: only record the confirmation. COMPLETED comes from the daily job (complete-due).
      if (order.receivedConfirmedAt)
        return bad(409, "Already confirmed as received");
      order.receivedConfirmedAt = now();
      order.actions = order.actions.filter((a) => a !== "CONFIRM_RECEIVED");
    } else return bad(409, "Action is not valid for this order");
    saveDB();
    return HttpResponse.json(shopperView(order));
  }),
  http.get(path("/seller/onboarding"), ({ request }) =>
    HttpResponse.json(onboardingView(getDB().onboarding[sellerId(request)!])),
  ),
  http.put(path("/seller/onboarding/:step"), async ({ params, request }) => {
    const step = params.step as OnboardingStep;
    const steps: OnboardingStep[] = [
      "shop",
      "owner",
      "documents",
      "bank",
      "terms",
    ];
    if (!steps.includes(step)) return bad(404, "Step not found");
    const onboarding = getDB().onboarding[sellerId(request)!];
    if (!["DRAFT", "REJECTED"].includes(onboarding.status))
      return bad(409, "Application cannot be edited");
    const input = await body<Record<string, unknown>>(request);
    const required: Record<OnboardingStep, string[]> = {
      shop: [
        "shopName",
        "slug",
        "description",
        "location",
        "contactPhone",
        "contactEmail",
      ],
      owner: ["fullName", "dateOfBirth", "idNumber"],
      documents: ["businessType"],
      bank: ["bankName", "accountNumber", "accountHolder"],
      terms: ["acceptedCommissionPlan", "acceptedAt"],
    };
    if (
      required[step].some(
        (field) =>
          typeof input[field] !== "string" || !String(input[field]).trim(),
      ) ||
      (step === "documents" &&
        (!(
          Array.isArray(input.documents) || Array.isArray(input.documentNames)
        ) ||
          !["INDIVIDUAL", "HOUSEHOLD", "COMPANY"].includes(
            String(input.businessType),
          ))) ||
      (step === "terms" && input.acceptedCommissionPlan !== "STANDARD_5")
    )
      return bad(422, "Complete all required fields");
    if (
      step === "bank" &&
      normalized(String(input.accountHolder ?? "")) !==
        normalized(onboarding.steps.owner?.fullName ?? "")
    )
      return bad(422, "Account holder must match owner name");
    const consumed: string[] = [];
    if (step === "owner") {
      // `{uploadId}` (uploads.md §4); a plain string is the legacy inline value.
      for (const [field, legacy] of [
        ["idFrontImage", "uploaded-front"],
        ["idBackImage", "uploaded-back"],
      ] as const) {
        const value = input[field];
        if (isUploadRef(value)) {
          const checked = checkAttach(
            request,
            [value.uploadId],
            ["SELLER_ID_IMAGE"],
          );
          if (!checked.ok) return bad(checked.status, checked.detail);
          input[field] = storedFile(checked.records[0]);
          consumed.push(value.uploadId);
        } else if (typeof value === "string" && value.trim()) {
          // A re-save without a new file sends the shown file name: keep the stored file.
          const existing = (
            onboarding.steps.owner as unknown as Record<string, unknown>
          )?.[field] as { name?: string; objectKey?: string } | undefined;
          input[field] =
            existing?.objectKey && existing.name === value
              ? existing
              : value.startsWith("data:")
                ? legacy
                : value;
        } else return bad(422, "Complete all required fields");
      }
    }
    let keptDocuments = false;
    if (
      step === "documents" &&
      !Array.isArray(input.documents) &&
      Array.isArray(input.documentNames)
    ) {
      // Same names as the stored files: keep them (a re-save without new files).
      const stored = onboarding.steps.documents?.documents as
        { name?: string; objectKey?: string }[] | undefined;
      const names = input.documentNames as string[];
      if (
        stored?.length &&
        stored.every((d) => d.objectKey) &&
        stored.length === names.length &&
        stored.every((d, i) => d.name === names[i])
      ) {
        input.documents = stored;
        delete input.documentNames;
        keptDocuments = true;
      }
    }
    if (
      step === "documents" &&
      !keptDocuments &&
      Array.isArray(input.documents)
    ) {
      const refs = input.documents as { uploadId?: string; name?: string }[];
      if (
        refs.length > UPLOAD_LIMITS.SELLER_DOCUMENT.maxCount ||
        refs.some((r) => !isUploadRef(r))
      )
        return bad(422, "This file cannot be used here.");
      const checked = checkAttach(
        request,
        refs.map((r) => r.uploadId!),
        ["SELLER_DOCUMENT"],
      );
      if (!checked.ok) return bad(checked.status, checked.detail);
      input.documents = checked.records.map((record, i) =>
        storedFile(record, refs[i].name?.trim() || record.fileName),
      );
      consumed.push(...refs.map((r) => r.uploadId!));
    }
    markAttached(consumed);
    Object.assign(onboarding.steps, { [step]: input });
    onboarding.currentStep =
      steps[Math.min(steps.indexOf(step) + 1, steps.length - 1)];
    saveDB();
    return HttpResponse.json(onboardingView(onboarding));
  }),
  // Dev: runs the daily job. Orders DELIVERED past the return window and without an open return
  // become COMPLETED. `?force=true` skips the window (a demo cannot wait seven days).
  http.post(path("/dev/orders/complete-due"), ({ request }) => {
    if (!identity(request)) return bad(401, "Authentication required");
    const force = new URL(request.url).searchParams.get("force") === "true";
    const openReturns = new Set(
      (getDB().returns ?? [])
        .filter((r) => OPEN_STATUSES.includes(r.status))
        .map((r) => r.orderId),
    );
    const completed: string[] = [];
    for (const order of getDB().orders as StoredOrder[]) {
      if (order.status !== "DELIVERED" || openReturns.has(order.id)) continue;
      const delivered = deliveredAt(order);
      const due =
        delivered !== undefined &&
        Date.now() >= delivered + RETURN_WINDOW_DAYS * 86400000;
      if (!force && !due) continue;
      transition(order, "COMPLETED", "Return window ended");
      release(order);
      completed.push(order.id);
    }
    if (completed.length) saveDB();
    return HttpResponse.json({
      completed: completed.length,
      orderIds: completed,
    });
  }),
  http.post(path("/seller/onboarding/submit"), ({ request }) => {
    const application = getDB().onboarding[sellerId(request)!];
    if (
      !["DRAFT", "REJECTED"].includes(application.status) ||
      !["shop", "owner", "documents", "bank", "terms"].every(
        (step) => step in application.steps,
      )
    )
      return bad(422, "Complete all steps first");
    application.status = "UNDER_REVIEW";
    saveDB();
    return HttpResponse.json(application);
  }),
  http.post(path("/dev/seller/onboarding/approve"), ({ request }) => {
    const application = getDB().onboarding[sellerId(request)!];
    if (application.status !== "UNDER_REVIEW")
      return bad(409, "Application is not under review");
    application.status = "APPROVED";
    saveDB();
    return HttpResponse.json(application);
  }),
  http.get(path("/seller/dashboard"), ({ request }) => {
    expire();
    const db = getDB();
    const orders = db.orders.filter((o) => o.seller.id === sellerId(request));
    const { finance } = ledger(sellerId(request)!);
    const count = (status: SellerOrderStatus) =>
      orders.filter((o) => o.status === status).length;
    const eligible = orders.filter(
      (o) => !["PENDING_PAYMENT", "CANCELLED"].includes(o.status),
    );
    const totals = (rows: typeof orders) => ({
      gross: rows
        .reduce((v, o) => v.plus(o.money.gross), new Big(0))
        .toFixed(0),
      net: rows.reduce((v, o) => v.plus(o.money.net), new Big(0)).toFixed(0),
    });
    const today = new Date().toISOString().slice(0, 10);
    return HttpResponse.json({
      toConfirm: count("PAID"),
      toPack: count("CONFIRMED"),
      readyToShip: count("PACKED"),
      revenueToday: totals(
        eligible.filter((o) => o.createdAt.slice(0, 10) === today),
      ),
      revenue30d: totals(
        eligible.filter(
          (o) => Date.parse(o.createdAt) >= Date.now() - 30 * 86400000,
        ),
      ),
      pendingEscrow: finance.pendingEscrow,
      walletBalance: finance.available,
      lowStockCount: db.products
        .filter((p) => p.seller.id === sellerId(request))
        .flatMap((p) => p.variants)
        .filter((v) => v.stock <= 5).length,
      cancelRate: "0",
      lateShipRate: "0",
      confirmDeadlines: orders
        .filter((o) => o.status === "PAID")
        .map((o) => ({
          orderId: o.id,
          orderNumber: o.orderNumber,
          dueAt: new Date(Date.parse(o.createdAt) + 86400000).toISOString(),
        })),
    });
  }),
  http.get(path("/seller/products"), ({ request }) => {
    expire();
    const u = new URL(request.url);
    const q = u.searchParams.get("q")?.toLowerCase();
    const status = u.searchParams.get("status");
    return HttpResponse.json(
      page(
        getDB()
          .products.filter(
            (p) =>
              p.seller.id === sellerId(request) &&
              (!q || p.name.toLowerCase().includes(q)) &&
              (!status || p.status === status),
          )
          .map((p) => ({
            ...p,
            variantCount: p.variants.length,
            totalStock: p.variants.reduce((sum, v) => sum + v.stock, 0),
          })),
        u,
      ),
    );
  }),
  http.post(path("/seller/products"), async ({ request }) => {
    const input = await body<ProductWrite>(request);
    const db = getDB();
    const category = db.categories.find((c) => c.slug === input.categorySlug);
    if (!category || !validProduct(input))
      return bad(422, "Name, category and variants are required");
    const images = resolveProductImages(request, input.images);
    if (!images.ok) return bad(images.status, images.detail);
    const video = resolveProductVideo(
      request,
      input.video,
      images.urls[0] ?? "",
    );
    if (!video.ok) return bad(video.status, video.detail);
    const variants = input.variants.map((v) => ({ ...v, id: v.id ?? id() }));
    const product: ProductDetail = {
      id: id(),
      slug: uniqueSlug(
        db.products.map((p) => p.slug),
        input.name,
      ),
      name: input.name,
      imageUrl: images.urls[0] ?? "",
      price: variants[0].price,
      rating: "0",
      ratingCount: 0,
      soldCount: 0,
      variantCount: variants.length,
      seller: db.sellers.find((s) => s.id === sellerId(request))!,
      inStock: variants.some((v) => v.stock > 0),
      description: input.description,
      images: images.urls,
      ...(video.video ? { video: video.video } : {}),
      attributes: input.attributes,
      options: input.options,
      variants,
      ...(input.shippingDimensions
        ? { shippingDimensions: input.shippingDimensions }
        : {}),
      category: { slug: category.slug, name: category.name },
      status: "DRAFT",
    };
    db.products.push(product);
    markAttached([...images.consumed, ...video.consumed]);
    saveDB();
    return HttpResponse.json(product, { status: 201 });
  }),
  http.get(path("/seller/products/:id"), ({ params, request }) => {
    expire();
    const p = getDB().products.find(
      (p) => p.id === params.id && p.seller.id === sellerId(request),
    );
    return p ? HttpResponse.json(p) : bad(404, "Product not found");
  }),
  http.put(path("/seller/products/:id"), async ({ request, params }) => {
    const p = getDB().products.find(
      (p) => p.id === params.id && p.seller.id === sellerId(request),
    );
    if (!p) return bad(404, "Product not found");
    const input = await body<ProductWrite>(request);
    const category = getDB().categories.find(
      (c) => c.slug === input.categorySlug,
    );
    if (!category || !validProduct(input))
      return bad(422, "Name, category and variants are required");
    const images = resolveProductImages(request, input.images);
    if (!images.ok) return bad(images.status, images.detail);
    const video = resolveProductVideo(
      request,
      input.video,
      images.urls[0] ?? "",
    );
    if (!video.ok) return bad(video.status, video.detail);
    const variants = input.variants.map((v) => ({ ...v, id: v.id ?? id() }));
    if (video.change === "remove") delete p.video;
    else if (video.change === "set") p.video = video.video;
    else if (p.video) p.video = { ...p.video, posterUrl: images.urls[0] ?? "" };
    markAttached([...images.consumed, ...video.consumed]);
    Object.assign(p, {
      name: input.name,
      description: input.description,
      images: images.urls,
      imageUrl: images.urls[0] ?? "",
      attributes: input.attributes,
      options: input.options,
      variants,
      variantCount: variants.length,
      shippingDimensions: input.shippingDimensions,
      price: input.variants[0].price,
      category: { slug: category.slug, name: category.name },
    });
    saveDB();
    return HttpResponse.json(p);
  }),
  http.post(path("/seller/products/:id/:action"), ({ params, request }) => {
    const p = getDB().products.find(
      (p) => p.id === params.id && p.seller.id === sellerId(request),
    );
    if (!p) return bad(404, "Product not found");
    if (
      params.action === "submit" &&
      ["DRAFT", "REJECTED"].includes(p.status)
    ) {
      p.status = "PENDING_REVIEW";
      // Manual review: stays PENDING_REVIEW until an admin acts. Auto: published after 5 s.
      if (!manualReview())
        (p as ProductDetail & { reviewAt?: string }).reviewAt = new Date(
          Date.now() + 5000,
        ).toISOString();
    } else if (params.action === "hide" && p.status === "LIVE")
      p.status = "HIDDEN";
    else if (params.action === "unhide" && p.status === "HIDDEN")
      p.status = "LIVE";
    else return bad(409, "Invalid product action");
    saveDB();
    return HttpResponse.json(p);
  }),
  http.get(path("/seller/inventory"), ({ request }) => {
    expire();
    const u = new URL(request.url);
    const q = u.searchParams.get("q")?.toLowerCase();
    const rows = getDB()
      .products.filter((p) => p.seller.id === sellerId(request))
      .flatMap((p) =>
        p.variants.map((v) => {
          const reserved = getDB()
            .orders.filter((o) => o.status === "PENDING_PAYMENT")
            .flatMap((o) => o.items)
            .filter(
              (i) => (i as typeof i & { variantId: string }).variantId === v.id,
            )
            .reduce((sum, i) => sum + i.quantity, 0);
          return {
            variantId: v.id,
            sku: v.sku,
            productName: p.name,
            variantLabel: Object.values(v.options).join(" / "),
            onHand: v.stock + reserved,
            reserved,
            available: v.stock,
          };
        }),
      )
      .filter(
        (r) =>
          (!q || `${r.sku} ${r.productName}`.toLowerCase().includes(q)) &&
          (u.searchParams.get("lowStock") !== "true" || r.available <= 5),
      );
    return HttpResponse.json(rows);
  }),
  http.post(
    path("/seller/inventory/:id/adjust"),
    async ({ params, request }) => {
      const variant = getDB()
        .products.filter((p) => p.seller.id === sellerId(request))
        .flatMap((p) => p.variants)
        .find((v) => v.id === params.id);
      if (!variant) return bad(404, "Variant not found");
      const input = await body<{ delta: number; reason: string }>(request);
      if (
        !Number.isInteger(input.delta) ||
        !input.delta ||
        !input.reason?.trim() ||
        variant.stock + input.delta < 0
      )
        return bad(422, "Invalid adjustment");
      variant.stock += input.delta;
      (getDB().movements[variant.id] ??= []).push({
        id: id(),
        delta: input.delta,
        reason: input.reason,
        at: now(),
      });
      saveDB();
      return HttpResponse.json(variant);
    },
  ),
  http.get(path("/seller/inventory/:id/movements"), ({ params, request }) => {
    if (
      !getDB().products.some(
        (p) =>
          p.seller.id === sellerId(request) &&
          p.variants.some((v) => v.id === params.id),
      )
    )
      return bad(404, "Variant not found");
    return HttpResponse.json(getDB().movements[String(params.id)] ?? []);
  }),
  http.get(path("/seller/orders"), ({ request }) => {
    expire();
    const u = new URL(request.url);
    const tab = u.searchParams.get("status") as SellerOrderTab | null;
    return HttpResponse.json(
      page(
        getDB()
          .orders.filter(
            (o) =>
              o.seller.id === sellerId(request) &&
              (!tab || sellerTabs[tab]?.includes(o.status)),
          )
          .map(sellerOrderView),
        u,
      ),
    );
  }),
  http.get(path("/seller/orders/:id"), ({ params, request }) => {
    expire();
    const order = getDB().orders.find(
      (o) => o.id === params.id && o.seller.id === sellerId(request),
    );
    return order
      ? HttpResponse.json(sellerOrderView(order))
      : bad(404, "Order not found");
  }),
  http.post(path("/seller/orders/:id/:action"), async ({ params, request }) => {
    expire();
    const order = getDB().orders.find(
      (o) => o.id === params.id && o.seller.id === sellerId(request),
    );
    if (!order) return bad(404, "Order not found");
    if (params.action === "confirm" && order.status === "PAID")
      transition(order, "CONFIRMED");
    else if (params.action === "pack" && order.status === "CONFIRMED")
      transition(order, "PACKED");
    else if (params.action === "handover" && order.status === "PACKED") {
      transition(order, "SHIPPED");
      order.shipment = {
        carrier: "Mock carrier",
        trackingNo: `TRACK-${id().slice(0, 8)}`,
        events: [
          { status: "SHIPPED", at: now(), location: order.seller.location },
        ],
      };
    } else if (params.action === "reject") {
      const input = await body<{ reason?: string }>(request);
      const reason = input.reason?.trim();
      if (!reason) return bad(422, "Reason required");
      if (order.status !== "PAID") return bad(409, "Invalid order action");
      const error = await cancelPaidOrder(order, reason);
      if (error) return error;
    } else return bad(409, "Invalid order action");
    saveDB();
    return HttpResponse.json(sellerOrderView(order));
  }),
  http.get(path("/seller/settings"), ({ request }) =>
    HttpResponse.json(getDB().settings[sellerId(request)!]),
  ),
  http.put(path("/seller/settings"), async ({ request }) => {
    const input =
      await body<import("../../features/commerce/types").SellerSettings>(
        request,
      );
    const { logo, banner, ...settings } = input;
    const refs = [
      ["logo", logo, "SHOP_LOGO"],
      ["banner", banner, "SHOP_BANNER"],
    ] as const;
    const consumed: string[] = [];
    for (const [field, ref, purpose] of refs) {
      if (ref === undefined) continue;
      if (!isUploadRef(ref)) return bad(422, "This file cannot be used here.");
      const checked = checkAttach(request, [ref.uploadId], [purpose]);
      if (!checked.ok) return bad(checked.status, checked.detail);
      settings[field === "logo" ? "logoUrl" : "bannerUrl"] = mockFileUrl(
        ref.uploadId,
      );
      consumed.push(ref.uploadId);
    }
    markAttached(consumed);
    getDB().settings[sellerId(request)!] = settings;
    saveDB();
    return HttpResponse.json(getDB().settings[sellerId(request)!]);
  }),
  ...financeHandlers({ path, sellerId, bad, page }),
  ...returnHandlers,
];
