import Big from "big.js";
import { http, HttpResponse } from "msw";
import type {
  AdminReturnDetail,
  AdminReturnSummary,
  ReturnAction,
  ReturnActor,
  ReturnCreate,
  ReturnDetail,
  ReturnReason,
  ReturnStatus,
  Returnable,
  SellerOrderDetail,
  SellerOrderStatus,
  SellerReturnDetail,
  SellerReturnSummary,
  SellerReturnTab,
  ShopperNotification,
} from "../../features/commerce/types";
import type { DB } from "./db";
import { getDB, saveDB } from "./db";
import { bankingData, identity } from "./auth";
import { paymentPort } from "./paymentPort";
import { SELLER_USER_IDS } from "./seed";
import {
  checkAttach,
  isUploadRef,
  markAttached,
  privateView,
  storedFile,
  type StoredFile,
} from "./uploads";

/** Business rules (docs/product/business-rules.md §8) — config in the real backend. */
export const RETURN_WINDOW_DAYS = 7;
export const SELLER_DECISION_HOURS = 48;
const DAY = 86400000;
const HOUR = 3600000;
const MAX_PHOTOS = 5;
const MAX_INLINE_PHOTO = 150_000;

export type StoredOrder = SellerOrderDetail & { ownerId: string };
export type StoredReturn = Omit<ReturnDetail, "actions" | "photos"> & {
  /** Private files by reference; `privateView` mints the short-lived url on every read. */
  photos: StoredFile[];
  ownerId: string;
  sellerId: string;
};

export const OPEN_STATUSES: ReturnStatus[] = [
  "REQUESTED",
  "APPROVED",
  "REJECTED",
  "DISPUTED",
];
const REASONS: ReturnReason[] = [
  "DAMAGED",
  "WRONG_ITEM",
  "NOT_AS_DESCRIBED",
  "CHANGED_MIND",
  "OTHER",
];
const sellerTabs: Record<SellerReturnTab, ReturnStatus[]> = {
  TO_DECIDE: ["REQUESTED"],
  WAITING_GOODS: ["APPROVED"],
  DISPUTED: ["DISPUTED"],
  DONE: ["REFUNDED", "CLOSED", "CANCELLED", "REJECTED"],
};

const uid = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const API = new URL("/api", location.origin).href;
const path = (value: string) => `${API}${value}`;

export const problem = (
  status: number,
  detail: string,
  fieldErrors: { field: string; message: string }[] = [],
) =>
  HttpResponse.json(
    {
      type: "about:blank",
      status,
      title:
        status === 404
          ? "Not Found"
          : status === 409
            ? "Conflict"
            : status === 403
              ? "Forbidden"
              : status === 401
                ? "Unauthorized"
                : "Invalid request",
      detail,
      fieldErrors:
        status === 422 || status === 400
          ? fieldErrors.length
            ? fieldErrors
            : [{ field: "request", message: detail }]
          : [],
    },
    { status, headers: { "Content-Type": "application/problem+json" } },
  );
const body = async <T>(request: Request): Promise<Partial<T>> => {
  try {
    return (await request.json()) as Partial<T>;
  } catch {
    return {};
  }
};
export function paged<T>(items: T[], url: URL) {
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
}

// ---------- rules ----------

export function deliveredAt(order: StoredOrder): number | undefined {
  const entry = [...order.timeline]
    .reverse()
    .find((step) => step.status === "DELIVERED");
  return entry ? Date.parse(entry.at) : undefined;
}
/** Quantity per order line already used by returns that are open or refunded. */
function usedQuantity(db: DB, order: StoredOrder, orderItemId: string) {
  return (db.returns ?? [])
    .filter(
      (r) =>
        r.orderId === order.id &&
        (r.status === "REFUNDED" || OPEN_STATUSES.includes(r.status)),
    )
    .flatMap((r) => r.items)
    .filter((item) => item.orderItemId === orderItemId)
    .reduce((sum, item) => sum + item.quantity, 0);
}
export function returnable(db: DB, order: StoredOrder): Returnable {
  const lines = order.items.map((item) => ({
    orderItemId: item.id,
    name: item.name,
    imageUrl: item.imageUrl,
    variantLabel: item.variantLabel,
    unitPrice: item.unitPrice,
    maxQuantity: Math.max(0, item.quantity - usedQuantity(db, order, item.id)),
  }));
  const delivered = deliveredAt(order);
  const windowEnd =
    delivered === undefined
      ? undefined
      : new Date(delivered + RETURN_WINDOW_DAYS * DAY).toISOString();
  const base = {
    ...(windowEnd ? { windowEndsAt: windowEnd } : {}),
    items: lines,
  };
  if (order.status !== "DELIVERED")
    return {
      eligible: false,
      reason:
        order.status === "RETURN_REQUESTED"
          ? "This order already has a return in progress."
          : "Only delivered orders can be returned.",
      ...base,
    };
  if (
    delivered === undefined ||
    Date.now() >= delivered + RETURN_WINDOW_DAYS * DAY
  )
    return {
      eligible: false,
      reason: `The ${RETURN_WINDOW_DAYS}-day return window has ended.`,
      ...base,
    };
  if (!lines.some((line) => line.maxQuantity > 0))
    return {
      eligible: false,
      reason: "Every item in this order has already been returned.",
      ...base,
    };
  return { eligible: true, ...base };
}
export const isReturnable = (order: StoredOrder) =>
  returnable(getDB(), order).eligible;

export function shopperActions(r: StoredReturn): ReturnAction[] {
  const actions: ReturnAction[] = [];
  if (r.status === "REQUESTED") actions.push("CANCEL");
  if (r.status === "REJECTED") actions.push("ESCALATE");
  if (OPEN_STATUSES.includes(r.status)) actions.push("MESSAGE");
  return actions;
}
const refundAmountOf = (items: { unitPrice: string; quantity: number }[]) =>
  items
    .reduce(
      (sum, i) => sum.plus(new Big(i.unitPrice).times(i.quantity)),
      new Big(0),
    )
    .toFixed(0);
const itemCountOf = (items: { quantity: number }[]) =>
  items.reduce((n, i) => n + i.quantity, 0);

// ---------- views ----------

const summaryOf = (r: StoredReturn) => ({
  id: r.id,
  returnNumber: r.returnNumber,
  orderId: r.orderId,
  orderNumber: r.orderNumber,
  seller: r.seller,
  status: r.status,
  reason: r.reason,
  itemCount: r.itemCount,
  refundAmount: r.refundAmount,
  createdAt: r.createdAt,
  ...(r.sellerDeadline ? { sellerDeadline: r.sellerDeadline } : {}),
});
export function shopperDetail(r: StoredReturn): ReturnDetail {
  const { ownerId: _o, sellerId: _s, ...rest } = r;
  void _o;
  void _s;
  return {
    ...rest,
    photos: r.photos.map(privateView),
    actions: shopperActions(r),
  };
}
export function sellerSummary(r: StoredReturn): SellerReturnSummary {
  return { ...summaryOf(r), buyer: buyerName(r) };
}
export function sellerDetail(r: StoredReturn): SellerReturnDetail {
  const { ownerId: _o, sellerId: _s, ...rest } = r;
  void _o;
  void _s;
  return {
    ...rest,
    photos: r.photos.map(privateView),
    buyer: buyerName(r),
  };
}
const buyerName = (r: StoredReturn) =>
  (getDB().orders as StoredOrder[]).find((o) => o.id === r.orderId)?.buyer
    .maskedName ?? "Shopper";
export function customerOf(r: StoredReturn) {
  const user = bankingData()?.users.find(
    (u) => r.ownerId === u.id || r.ownerId === `phone:${u.phone}`,
  );
  const order = (getDB().orders as StoredOrder[]).find(
    (o) => o.id === r.orderId,
  );
  return {
    id: user?.id ?? r.ownerId,
    name: user?.fullName ?? order?.shippingAddress.recipient ?? "Shopper",
    phone: user?.phone ?? order?.shippingAddress.phone ?? "",
  };
}
export function adminSummary(r: StoredReturn): AdminReturnSummary {
  const { id: _id, ...customer } = customerOf(r);
  void _id;
  return { ...summaryOf(r), customer };
}
export function adminDetail(r: StoredReturn): AdminReturnDetail {
  const { ownerId: _o, sellerId: _s, ...rest } = r;
  void _o;
  void _s;
  const order = (getDB().orders as StoredOrder[]).find(
    (o) => o.id === r.orderId,
  );
  return {
    ...rest,
    photos: r.photos.map(privateView),
    customer: customerOf(r),
    sellerOrderId: r.orderId,
    paymentMethod: order?.payment.method ?? "WALLET",
  };
}

// ---------- state machine ----------

function syncOrder(r: StoredReturn) {
  const order = (getDB().orders as StoredOrder[]).find(
    (o) => o.id === r.orderId,
  );
  if (!order) return;
  const target: SellerOrderStatus = OPEN_STATUSES.includes(r.status)
    ? "RETURN_REQUESTED"
    : r.status === "REFUNDED"
      ? "REFUNDED"
      : "DELIVERED";
  if (order.status === target) return;
  order.status = target;
  order.actions =
    target === "DELIVERED"
      ? [
          ...(order.receivedConfirmedAt ? [] : (["CONFIRM_RECEIVED"] as const)),
          "RETURN",
          "TRACK",
        ]
      : [];
  order.timeline.push({
    status: target,
    at: now(),
    note: `Return ${r.returnNumber} ${r.status.toLowerCase()}`,
  });
}
function push(
  r: StoredReturn,
  status: StoredReturn["timeline"][number]["status"],
  actor: ReturnActor,
  note?: string,
) {
  r.timeline.push({ status, at: now(), actor, ...(note ? { note } : {}) });
}
export function moveReturn(
  r: StoredReturn,
  status: ReturnStatus,
  actor: ReturnActor,
  note?: string,
) {
  r.status = status;
  if (status !== "REQUESTED") delete r.sellerDeadline;
  push(r, status, actor, note);
  syncOrder(r);
}
export function message(
  r: StoredReturn,
  from: "SHOPPER" | "SELLER" | "SUPPORT",
  text: string,
) {
  r.messages.push({ id: uid(), from, text, at: now() });
}
/** The 48 h rule: an undecided request is approved automatically. */
export function sweepReturns() {
  const db = getDB();
  let changed = false;
  for (const r of db.returns ?? [])
    if (
      r.status === "REQUESTED" &&
      r.sellerDeadline &&
      Date.parse(r.sellerDeadline) <= Date.now()
    ) {
      moveReturn(
        r,
        "APPROVED",
        "SYSTEM",
        "Seller did not decide within 48 hours",
      );
      changed = true;
    }
  if (changed) saveDB();
}
export function walletUserId(ownerId: string) {
  if (!ownerId.startsWith("phone:")) return ownerId;
  const phone = ownerId.slice(6);
  return bankingData()?.users.find((u) => u.phone === phone)?.id ?? ownerId;
}
/** Runs the refund through the payment port and finishes the return. */
export async function payRefund(
  r: StoredReturn,
  actor: ReturnActor,
  note?: string,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const result = await paymentPort.refund(
    walletUserId(r.ownerId),
    r.refundAmount,
    {
      returnId: r.id,
      sellerOrderId: r.orderId,
    },
  );
  if (!result.ok) {
    r.refund = { amount: r.refundAmount, status: "PENDING" };
    saveDB();
    return result;
  }
  r.refund = {
    amount: r.refundAmount,
    status: "SUCCEEDED",
    ...(result.journalRef ? { journalRef: result.journalRef } : {}),
  };
  moveReturn(r, "REFUNDED", actor, note);
  saveDB();
  return { ok: true };
}
export function validateCreate(
  db: DB,
  order: StoredOrder,
  input: Partial<ReturnCreate>,
): string | undefined {
  const check = returnable(db, order);
  if (!check.eligible) return check.reason ?? "This order cannot be returned.";
  if (!Array.isArray(input.items) || !input.items.length)
    return "Choose at least one item to return.";
  const seen = new Set<string>();
  for (const line of input.items) {
    const stock = check.items.find((i) => i.orderItemId === line.orderItemId);
    if (!stock || seen.has(line.orderItemId))
      return "One of the items is not part of this order.";
    seen.add(line.orderItemId);
    if (!Number.isInteger(line.quantity) || line.quantity < 1)
      return "Quantity must be a whole number of at least 1.";
    if (line.quantity > stock.maxQuantity)
      return `You can return at most ${stock.maxQuantity} of ${stock.name}.`;
  }
  if (!REASONS.includes(input.reason as ReturnReason))
    return "Choose a return reason.";
  if (!["ORIGINAL", "WALLET"].includes(String(input.refundTo)))
    return "Choose where to send the refund.";
  if (!Array.isArray(input.photos) || input.photos.length > MAX_PHOTOS)
    return `Add at most ${MAX_PHOTOS} photos.`;
  if (input.photos.some((p) => typeof p !== "string" && !isUploadRef(p)))
    return "This file cannot be used here.";
  return undefined;
}
export function createReturn(
  db: DB,
  order: StoredOrder,
  input: ReturnCreate,
  photos: StoredFile[],
): StoredReturn {
  const items = input.items.map((line) => {
    const item = order.items.find((i) => i.id === line.orderItemId)!;
    return {
      orderItemId: item.id,
      name: item.name,
      imageUrl: item.imageUrl,
      variantLabel: item.variantLabel,
      unitPrice: item.unitPrice,
      quantity: line.quantity,
    };
  });
  const createdAt = now();
  const r: StoredReturn = {
    id: uid(),
    returnNumber: `RET-${createdAt.slice(2, 10).replaceAll("-", "")}-${String((db.returns?.length ?? 0) + 1).padStart(4, "0")}`,
    orderId: order.id,
    orderNumber: order.orderNumber,
    seller: order.seller,
    status: "REQUESTED",
    reason: input.reason,
    itemCount: itemCountOf(items),
    refundAmount: refundAmountOf(items),
    createdAt,
    sellerDeadline: new Date(
      Date.now() + SELLER_DECISION_HOURS * HOUR,
    ).toISOString(),
    items,
    ...(input.comment?.trim() ? { comment: input.comment.trim() } : {}),
    photos,
    refundTo: input.refundTo,
    timeline: [{ status: "REQUESTED", at: createdAt, actor: "SHOPPER" }],
    messages: [],
    ownerId: order.ownerId,
    sellerId: order.seller.id,
  };
  (db.returns ??= []).push(r);
  syncOrder(r);
  return r;
}

// ---------- seed ----------

const SEED_REASONS: ReturnReason[] = [
  "DAMAGED",
  "NOT_AS_DESCRIBED",
  "WRONG_ITEM",
  "CHANGED_MIND",
  "OTHER",
];
function ensureItemIds(db: DB) {
  for (const order of db.orders)
    for (const item of order.items as { id?: string }[]) item.id ??= uid();
}
/** Adds the return state to a commerce DB that has none (fresh seed or older storage). */
export function seedReturns(db: DB) {
  ensureItemIds(db);
  if (db.returns) return;
  db.returns = [];
  const orders = db.orders as StoredOrder[];
  const clone = (
    base: StoredOrder,
    index: number,
    status: SellerOrderStatus,
  ) => {
    const copy = structuredClone(base) as StoredOrder;
    copy.id = uid();
    copy.orderNumber = `${base.orderNumber.replace(/-[A-Z]$/, "")}-R${index}`;
    for (const item of copy.items) item.id = uid();
    copy.status = "DELIVERED";
    copy.actions = [];
    copy.timeline = copy.timeline.filter((s) =>
      [
        "PENDING_PAYMENT",
        "PAID",
        "CONFIRMED",
        "PACKED",
        "SHIPPED",
        "DELIVERED",
      ].includes(s.status),
    );
    if (status !== "DELIVERED") {
      copy.status = status;
      copy.timeline.push({ status, at: now() });
    }
    orders.push(copy);
    return copy;
  };
  let counter = 0;
  const seed = (
    order: StoredOrder,
    status: ReturnStatus,
    reason: ReturnReason,
    steps: {
      status: ReturnStatus | "RECEIVED";
      actor: ReturnActor;
      note?: string;
    }[],
    extra: Partial<StoredReturn> = {},
  ) => {
    counter += 1;
    const delivered = deliveredAt(order) ?? Date.now() - 2 * DAY;
    const start = delivered + Math.min(HOUR, (Date.now() - delivered) / 4);
    const step = Math.max(60000, (Date.now() - start) / (steps.length + 2));
    const items = order.items.map((item) => ({
      orderItemId: item.id,
      name: item.name,
      imageUrl: item.imageUrl,
      variantLabel: item.variantLabel,
      unitPrice: item.unitPrice,
      quantity: item.quantity,
    }));
    const createdAt = new Date(start).toISOString();
    const r: StoredReturn = {
      id: uid(),
      returnNumber: `RET-261201-${String(counter).padStart(4, "0")}`,
      orderId: order.id,
      orderNumber: order.orderNumber,
      seller: order.seller,
      status,
      reason,
      itemCount: itemCountOf(items),
      refundAmount: refundAmountOf(items),
      createdAt,
      items,
      comment: "The item does not match what I expected.",
      photos: [],
      refundTo: "WALLET",
      timeline: [
        { status: "REQUESTED", at: createdAt, actor: "SHOPPER" },
        ...steps.map((s, i) => ({
          status: s.status,
          at: new Date(start + (i + 1) * step).toISOString(),
          actor: s.actor,
          ...(s.note ? { note: s.note } : {}),
        })),
      ],
      messages: [],
      ownerId: order.ownerId,
      sellerId: order.seller.id,
      ...extra,
    };
    db.returns!.push(r);
    return r;
  };
  const owners = [...new Set(orders.map((o) => o.ownerId))].sort();
  owners.forEach((owner, index) => {
    const mine = orders.filter((o) => o.ownerId === owner);
    const first = (s: SellerOrderStatus) => mine.find((o) => o.status === s);
    const requested = first("RETURN_REQUESTED");
    if (requested)
      seed(
        requested,
        "REQUESTED",
        SEED_REASONS[index % SEED_REASONS.length],
        [],
        {
          sellerDeadline: new Date(Date.now() + 36 * HOUR).toISOString(),
        },
      );
    const refunded = first("REFUNDED");
    if (refunded)
      seed(
        refunded,
        "REFUNDED",
        "DAMAGED",
        [
          { status: "APPROVED", actor: "SELLER" },
          { status: "RECEIVED", actor: "SELLER" },
          { status: "REFUNDED", actor: "SYSTEM" },
        ],
        {
          refund: {
            amount: refundAmountOf(refunded.items),
            status: "SUCCEEDED",
            journalRef: `REFUND:seed-${index + 1}`,
          },
        },
      );
    const delivered = first("DELIVERED");
    if (!delivered) return;
    if (index === 1) {
      // A closed dispute leaves the order DELIVERED and still returnable.
      seed(
        delivered,
        "CLOSED",
        "OTHER",
        [
          {
            status: "REJECTED",
            actor: "SELLER",
            note: "Item shows signs of use.",
          },
          { status: "DISPUTED", actor: "SHOPPER", note: "It was never used." },
          {
            status: "CLOSED",
            actor: "SUPPORT",
            note: "Seller evidence accepted.",
          },
        ],
        {
          rejectionReason: "Item shows signs of use.",
          dispute: {
            openedAt: now(),
            note: "It was never used.",
            outcome: "RELEASE",
            decidedAt: now(),
            decisionNote: "Seller evidence accepted.",
          },
        },
      );
      return;
    }
    if (index !== 0) return;
    const approved = clone(delivered, 1, "RETURN_REQUESTED");
    seed(approved, "APPROVED", "NOT_AS_DESCRIBED", [
      {
        status: "APPROVED",
        actor: "SELLER",
        note: "Please ship it back within 5 days.",
      },
    ]);
    const rejected = clone(delivered, 2, "RETURN_REQUESTED");
    seed(
      rejected,
      "REJECTED",
      "CHANGED_MIND",
      [
        {
          status: "REJECTED",
          actor: "SELLER",
          note: "Used items cannot be returned.",
        },
      ],
      { rejectionReason: "Used items cannot be returned." },
    );
    const disputed = clone(delivered, 3, "RETURN_REQUESTED");
    seed(
      disputed,
      "DISPUTED",
      "WRONG_ITEM",
      [
        {
          status: "REJECTED",
          actor: "SELLER",
          note: "The item matches the listing.",
        },
        {
          status: "DISPUTED",
          actor: "SHOPPER",
          note: "I received a different colour.",
        },
      ],
      {
        rejectionReason: "The item matches the listing.",
        dispute: {
          openedAt: now(),
          note: "I received a different colour.",
        },
      },
    );
  });
}

// ---------- notifications ----------

const returnTitle: Record<string, string> = {
  APPROVED: "Return approved",
  REJECTED: "Return rejected",
  DISPUTED: "Return under review",
  REFUNDED: "Return refunded",
  CLOSED: "Return closed",
  CANCELLED: "Return cancelled",
};
export function returnNotifications(
  mine: (r: StoredReturn) => boolean,
  readAt: Record<string, string>,
): ShopperNotification[] {
  return (getDB().returns ?? []).filter(mine).flatMap((r) => [
    ...r.timeline
      .map((step, index) => ({ step, index }))
      .filter(
        ({ step }) => step.actor !== "SHOPPER" && step.status !== "RECEIVED",
      )
      .map(({ step, index }): ShopperNotification => {
        const id = `return-${r.id}-t${index}`;
        return {
          id,
          kind: step.status === "REFUNDED" ? "PAYMENT" : "ORDER",
          title: returnTitle[step.status] ?? "Return update",
          body: `${r.returnNumber}: ${step.note ?? `status is now ${step.status.toLowerCase()}`}.`,
          href: `/me/returns/${r.id}`,
          createdAt: step.at,
          readAt: readAt[id] ?? null,
        };
      }),
    ...r.messages
      .filter((m) => m.from !== "SHOPPER")
      .map((m): ShopperNotification => {
        const id = `return-${r.id}-m${m.id}`;
        return {
          id,
          kind: "ORDER",
          title: "New message about your return",
          body: `${r.returnNumber}: ${m.text}`,
          href: `/me/returns/${r.id}`,
          createdAt: m.at,
          readAt: readAt[id] ?? null,
        };
      }),
  ]);
}

// ---------- handlers ----------

const shopperGuard = ({ request }: { request: Request }) => {
  const user = identity(request);
  if (!user) return problem(401, "Authentication required");
  if (!user.roles.includes("SHOPPER")) return problem(403, "Forbidden");
};
const sellerIdOf = (request: Request) => {
  const user = identity(request);
  return getDB().sellers[
    SELLER_USER_IDS.indexOf(user?.id as (typeof SELLER_USER_IDS)[number])
  ]?.id;
};
const owns = (request: Request, ownerId: string) => {
  const user = identity(request)!;
  return ownerId === user.id || ownerId === `phone:${user.phone}`;
};
const ownedReturn = (request: Request, id: unknown) =>
  (getDB().returns ?? []).find((r) => r.id === id && owns(request, r.ownerId));
const sellerReturn = (request: Request, id: unknown) =>
  (getDB().returns ?? []).find(
    (r) => r.id === id && r.sellerId === sellerIdOf(request),
  );
const textOf = (input: { text?: unknown }) =>
  typeof input.text === "string" ? input.text.trim() : "";

export const returnGuards = [
  http.all(path("/me/returns"), shopperGuard),
  http.all(path("/me/returns/*"), shopperGuard),
];

export const returnHandlers = [
  http.get(path("/me/orders/:id/returnable"), ({ params, request }) => {
    sweepReturns();
    const order = (getDB().orders as StoredOrder[]).find(
      (o) => o.id === params.id && owns(request, o.ownerId),
    );
    return order
      ? HttpResponse.json(returnable(getDB(), order))
      : problem(404, "Order not found");
  }),
  http.post(path("/me/returns"), async ({ request }) => {
    sweepReturns();
    const db = getDB();
    const user = identity(request)!;
    const rawKey = request.headers.get("Idempotency-Key");
    if (!rawKey) return problem(400, "Idempotency-Key is required");
    const key = `${user.id}:return:${rawKey}`;
    const input = await body<ReturnCreate>(request);
    const serialized = JSON.stringify(input);
    const previous = db.keys[key];
    if (previous)
      return previous.body === serialized
        ? HttpResponse.json(previous.result as ReturnDetail, { status: 201 })
        : problem(409, "Idempotency key already used");
    const order = (db.orders as StoredOrder[]).find(
      (o) => o.id === input.orderId && owns(request, o.ownerId),
    );
    if (!order) return problem(404, "Order not found");
    const error = validateCreate(db, order, input);
    if (error) return problem(422, error);
    const refs = (input.photos ?? []).filter(isUploadRef);
    const attached = checkAttach(
      request,
      refs.map((r) => r.uploadId),
      ["RETURN_PHOTO"],
    );
    if (!attached.ok) return problem(attached.status, attached.detail);
    // Legacy inline pictures (before uploads) keep working as `legacyUrl`.
    let upload = 0;
    const photos = (input.photos ?? []).map((p, i): StoredFile => {
      if (isUploadRef(p)) return storedFile(attached.records[upload++]);
      return {
        objectKey: `return-evidence/legacy/photo-${i + 1}`,
        name: `photo-${i + 1}.jpg`,
        contentType: "image/jpeg",
        size: p.length,
        legacyUrl: p.length > MAX_INLINE_PHOTO ? "" : p,
      };
    });
    const created = createReturn(db, order, input as ReturnCreate, photos);
    markAttached(refs.map((r) => r.uploadId));
    const result = shopperDetail(created);
    db.keys[key] = { body: serialized, result };
    saveDB();
    return HttpResponse.json(result, { status: 201 });
  }),
  http.get(path("/me/returns"), ({ request }) => {
    sweepReturns();
    const u = new URL(request.url);
    const status = u.searchParams.get("status");
    if (status && !["OPEN", "DONE"].includes(status))
      return problem(400, "Invalid return status filter");
    const rows = (getDB().returns ?? [])
      .filter(
        (r) =>
          owns(request, r.ownerId) &&
          (!status || (status === "OPEN") === OPEN_STATUSES.includes(r.status)),
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(summaryOf);
    return HttpResponse.json(paged(rows, u));
  }),
  http.get(path("/me/returns/:id"), ({ params, request }) => {
    sweepReturns();
    const r = ownedReturn(request, params.id);
    return r
      ? HttpResponse.json(shopperDetail(r))
      : problem(404, "Return not found");
  }),
  http.post(path("/me/returns/:id/cancel"), ({ params, request }) => {
    sweepReturns();
    const r = ownedReturn(request, params.id);
    if (!r) return problem(404, "Return not found");
    if (r.status !== "REQUESTED")
      return problem(
        409,
        "Only a return waiting for the seller can be cancelled",
      );
    moveReturn(r, "CANCELLED", "SHOPPER");
    saveDB();
    return HttpResponse.json(shopperDetail(r));
  }),
  http.post(path("/me/returns/:id/messages"), async ({ params, request }) => {
    sweepReturns();
    const r = ownedReturn(request, params.id);
    if (!r) return problem(404, "Return not found");
    const text = textOf(await body<{ text: string }>(request));
    if (!text) return problem(422, "Write a message first");
    if (!OPEN_STATUSES.includes(r.status))
      return problem(409, "This return is closed for messages");
    message(r, "SHOPPER", text);
    saveDB();
    return HttpResponse.json(shopperDetail(r));
  }),
  http.post(path("/me/returns/:id/escalate"), async ({ params, request }) => {
    sweepReturns();
    const r = ownedReturn(request, params.id);
    if (!r) return problem(404, "Return not found");
    const note = textOf({ text: (await body<{ note: string }>(request)).note });
    if (!note) return problem(422, "Tell support why you disagree");
    if (r.status !== "REJECTED")
      return problem(409, "Only a rejected return can be escalated");
    r.dispute = { openedAt: now(), note };
    moveReturn(r, "DISPUTED", "SHOPPER", note);
    saveDB();
    return HttpResponse.json(shopperDetail(r));
  }),

  http.get(path("/seller/returns"), ({ request }) => {
    sweepReturns();
    const u = new URL(request.url);
    const tab = u.searchParams.get("status") as SellerReturnTab | null;
    if (tab && !Object.hasOwn(sellerTabs, tab))
      return problem(400, "Invalid return status filter");
    const rows = (getDB().returns ?? [])
      .filter(
        (r) =>
          r.sellerId === sellerIdOf(request) &&
          (!tab || sellerTabs[tab].includes(r.status)),
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(sellerSummary);
    return HttpResponse.json(paged(rows, u));
  }),
  http.get(path("/seller/returns/:id"), ({ params, request }) => {
    sweepReturns();
    const r = sellerReturn(request, params.id);
    return r
      ? HttpResponse.json(sellerDetail(r))
      : problem(404, "Return not found");
  }),
  http.post(
    path("/seller/returns/:id/approve"),
    async ({ params, request }) => {
      sweepReturns();
      const r = sellerReturn(request, params.id);
      if (!r) return problem(404, "Return not found");
      if (r.status !== "REQUESTED")
        return problem(409, "Only a requested return can be approved");
      const note = textOf({
        text: (await body<{ note: string }>(request)).note,
      });
      moveReturn(r, "APPROVED", "SELLER", note || undefined);
      saveDB();
      return HttpResponse.json(sellerDetail(r));
    },
  ),
  http.post(path("/seller/returns/:id/reject"), async ({ params, request }) => {
    sweepReturns();
    const r = sellerReturn(request, params.id);
    if (!r) return problem(404, "Return not found");
    const reason = textOf({
      text: (await body<{ reason: string }>(request)).reason,
    });
    if (!reason) return problem(422, "A reason is required");
    if (r.status !== "REQUESTED")
      return problem(409, "Only a requested return can be rejected");
    r.rejectionReason = reason;
    moveReturn(r, "REJECTED", "SELLER", reason);
    saveDB();
    return HttpResponse.json(sellerDetail(r));
  }),
  http.post(
    path("/seller/returns/:id/confirm-received"),
    async ({ params, request }) => {
      sweepReturns();
      const r = sellerReturn(request, params.id);
      if (!r) return problem(404, "Return not found");
      if (r.status !== "APPROVED")
        return problem(409, "Only an approved return can be received");
      if (!r.timeline.some((s) => s.status === "RECEIVED"))
        push(r, "RECEIVED", "SELLER");
      const result = await payRefund(r, "SYSTEM");
      if (!result.ok)
        return problem(409, `The refund failed: ${result.reason}`);
      return HttpResponse.json(sellerDetail(r));
    },
  ),
  http.post(
    path("/seller/returns/:id/messages"),
    async ({ params, request }) => {
      sweepReturns();
      const r = sellerReturn(request, params.id);
      if (!r) return problem(404, "Return not found");
      const text = textOf(await body<{ text: string }>(request));
      if (!text) return problem(422, "Write a message first");
      if (!OPEN_STATUSES.includes(r.status))
        return problem(409, "This return is closed for messages");
      message(r, "SELLER", text);
      saveDB();
      return HttpResponse.json(sellerDetail(r));
    },
  ),

  http.post(path("/dev/returns/:id/expire-deadline"), ({ params, request }) => {
    if (!identity(request)) return problem(401, "Authentication required");
    const r = (getDB().returns ?? []).find((x) => x.id === params.id);
    if (!r) return problem(404, "Return not found");
    if (r.status !== "REQUESTED")
      return problem(409, "Only a requested return has a deadline");
    r.sellerDeadline = new Date(Date.now() - 1000).toISOString();
    sweepReturns();
    return HttpResponse.json(shopperDetail(r));
  }),
];
