import { beforeEach, describe, expect, it, vi } from "vitest";
import { server } from "../setup";
import type { CheckoutResult } from "../../features/commerce/types";
import { adminMarketplaceHandlers } from "../../mocks/admin-marketplace";
import {
  bankingHandlers,
  bankingTrialBalance,
  resetBanking,
} from "../../mocks/banking";
import { paymentPort } from "../../mocks/commerce/paymentPort";
import { commerceHandlers } from "../../mocks/commerce";
import {
  getDB,
  reloadCommerceDB,
  resetCommerceDB,
  saveDB,
} from "../../mocks/commerce/db";
const request = async (
  path: string,
  method = "GET",
  data?: unknown,
  key?: string,
  token = "shopper-token",
) =>
  fetch(new URL(`/api${path}`, location.origin), {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
      ...(key ? { "Idempotency-Key": key } : {}),
    },
    ...(data ? { body: JSON.stringify(data) } : {}),
  });
async function checkout(token = "shopper-token", method = "VIETQR") {
  const send = (path: string, verb = "GET", data?: unknown, key?: string) =>
    request(path, verb, data, key, token);
  const db = getDB();
  const products = [db.products[1], db.products[2]];
  for (const product of products)
    await send("/cart/items", "POST", {
      variantId: product.variants[0].id,
      quantity: 1,
    });
  const cart = await (await send("/cart")).json();
  const items = cart.groups.flatMap((group: { items: { id: string }[] }) =>
    group.items.map((i) => i.id),
  );
  const shippingOptionIds = Object.fromEntries(
    cart.groups.map((group: { seller: { id: string } }) => [
      group.seller.id,
      "standard",
    ]),
  );
  return send(
    "/checkout",
    "POST",
    {
      cartItemIds: items,
      addressId: "address",
      shippingOptionIds,
      paymentMethod: method,
    },
    "checkout-key",
  );
}
beforeEach(() => {
  localStorage.setItem(
    "payment-banking-mock-v3",
    JSON.stringify({
      users: [
        {
          id: "shopper-1",
          phone: "0900000001",
          fullName: "Shopper",
          roles: ["SHOPPER"],
          status: "ACTIVE",
        },
      ],
      sessions: { "shopper-token": "shopper-1" },
      addresses: {},
    }),
  );
  resetCommerceDB();
  server.use(...commerceHandlers);
});
describe("commerce checkout", () => {
  it("splits orders by seller and maps successful payment to paid", async () => {
    const response = await checkout();
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.sellerOrders).toHaveLength(2);
    const result = await request(
      `/dev/payment-intents/${data.paymentIntent.id}/simulate`,
      "POST",
      { outcome: "SUCCEEDED" },
    );
    expect((await result.json()).status).toBe("SUCCEEDED");
    const orders = await (await request("/me/orders?tab=TO_SHIP")).json();
    expect(
      orders.content.filter(
        (o: { parentOrderId: string }) =>
          o.parentOrderId === data.parentOrderId,
      ),
    ).toHaveLength(2);
    expect(
      orders.content
        .filter(
          (o: { parentOrderId: string }) =>
            o.parentOrderId === data.parentOrderId,
        )
        .every((o: { status: string }) => o.status === "PAID"),
    ).toBe(true);
  });
  it("retains failed reservations for retry and releases them on expiry", async () => {
    const first = getDB().products[1].variants[0];
    const original = first.stock;
    const result = await (await checkout()).json();
    expect(first.stock).toBe(original - 1);
    await request(
      `/dev/payment-intents/${result.paymentIntent.id}/simulate`,
      "POST",
      { outcome: "FAILED" },
    );
    expect(first.stock).toBe(original - 1);
    expect(
      (await (await request("/me/orders?tab=TO_PAY")).json()).content.filter(
        (o: { parentOrderId: string }) =>
          o.parentOrderId === result.parentOrderId,
      ).length,
    ).toBe(2);
    const retry = await (
      await request(
        `/me/orders/${result.parentOrderId}/pay`,
        "POST",
        { paymentMethod: "VIETQR" },
        "retry-key",
      )
    ).json();
    expect(retry.parentOrderId).toBe(result.parentOrderId);
    expect(retry.orderNumber).toBe(result.orderNumber);
    expect(retry.expiresAt).toBe(result.paymentIntent.expiresAt);
    const detail = await (
      await request(`/me/orders/${result.sellerOrders[0].id}`)
    ).json();
    expect(detail.paymentIntentId).toBe(retry.id);
    expect(
      (
        await request(
          `/me/orders/${result.parentOrderId}/pay`,
          "POST",
          { paymentMethod: "VIETQR" },
          "other-key",
        )
      ).status,
    ).toBe(409);
    await request(`/dev/payment-intents/${retry.id}/simulate`, "POST", {
      outcome: "SUCCEEDED",
    });
    expect(
      getDB()
        .orders.filter((o) => o.parentOrderId === result.parentOrderId)
        .every((o) => o.status === "PAID"),
    ).toBe(true);
    resetCommerceDB();
    const second = getDB().products[1].variants[0];
    const stock = second.stock;
    const again = await (await checkout()).json();
    const variantId = second.id;
    reloadCommerceDB();
    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 900001);
    expect(
      (
        await (
          await request(`/payment-intents/${again.paymentIntent.id}`)
        ).json()
      ).status,
    ).toBe("EXPIRED");
    expect(
      getDB()
        .products.flatMap((p) => p.variants)
        .find((v) => v.id === variantId)?.stock,
    ).toBe(stock + 1); // The seeded reservation for this SKU also expires.
    vi.useRealTimers();
  });
  it("rejects quantities above available stock", async () => {
    const v = getDB().products[1].variants[0];
    expect(
      (
        await request("/cart/items", "POST", {
          variantId: v.id,
          quantity: v.stock + 1,
        })
      ).status,
    ).toBe(422);
  });
  it("expires a failed payment and rejects retries after the reservation deadline", async () => {
    const product = getDB().products[1];
    const stock = product.variants[0].stock;
    const result = await (await checkout()).json();
    await request(
      `/dev/payment-intents/${result.paymentIntent.id}/simulate`,
      "POST",
      { outcome: "FAILED" },
    );
    reloadCommerceDB();
    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 900001);
    const response = await request(
      `/me/orders/${result.parentOrderId}/pay`,
      "POST",
      { paymentMethod: "VIETQR" },
      "late",
    );
    expect(response.status).toBe(409);
    expect(
      getDB()
        .orders.filter((o) => o.parentOrderId === result.parentOrderId)
        .every((o) => o.status === "CANCELLED"),
    ).toBe(true);
    expect(
      getDB().products.find((p) => p.id === product.id)?.variants[0].stock,
    ).toBe(stock + 1);
    vi.useRealTimers();
  });
});

describe("refunds, stock and seller totals", () => {
  async function login(login: string) {
    const response = await request("/auth/login", "POST", {
      login,
      password: "demo123",
    });
    expect(response.status).toBe(200);
    return (await response.json()) as {
      accessToken: string;
      user: { id: string };
    };
  }

  async function paidCheckout(token: string) {
    const result = (await (await checkout(token)).json()) as CheckoutResult;
    const response = await request(
      "/dev/payment-intents/" + result.paymentIntent.id + "/simulate",
      "POST",
      { outcome: "SUCCEEDED" },
      undefined,
      token,
    );
    expect(response.status).toBe(200);
    return result;
  }

  beforeEach(() => {
    resetBanking();
    server.use(...bankingHandlers, ...adminMarketplaceHandlers);
  });

  it.each(["shopper", "admin"])(
    "refunds both seller orders exactly once when the second is cancelled by %s",
    async (actor) => {
      const shopper = await login("0900000001");
      const token = shopper.accessToken;
      const wallet = async () =>
        (await (
          await request("/wallets/me", "GET", undefined, undefined, token)
        ).json()) as {
          availableBalance: string;
        };
      const before = BigInt((await wallet()).availableBalance);
      const variants = [
        getDB().products[1].variants[0],
        getDB().products[2].variants[0],
      ];
      const stock = variants.map((variant) => variant.stock);
      const result = await paidCheckout(token);
      const [a, b] = result.sellerOrders;
      const firstPath = "/me/orders/" + a.id + "/cancel";
      const secondPath =
        actor === "admin"
          ? "/admin/marketplace-orders/" + b.id + "/cancel"
          : "/me/orders/" + b.id + "/cancel";
      const secondToken =
        actor === "admin" ? (await login("admin")).accessToken : token;
      expect(
        (
          await request(
            firstPath,
            "POST",
            { reason: "Changed plans" },
            undefined,
            token,
          )
        ).status,
      ).toBe(200);
      expect(BigInt((await wallet()).availableBalance) - before).toBe(
        BigInt(a.total),
      );
      expect(
        (
          await request(
            secondPath,
            "POST",
            { reason: "Changed plans" },
            undefined,
            secondToken,
          )
        ).status,
      ).toBe(200);
      expect(
        (
          await request(
            firstPath,
            "POST",
            { reason: "Again" },
            undefined,
            token,
          )
        ).status,
      ).toBe(409);
      expect(
        (
          await request(
            secondPath,
            "POST",
            { reason: "Again" },
            undefined,
            secondToken,
          )
        ).status,
      ).toBe(409);
      expect(BigInt((await wallet()).availableBalance) - before).toBe(
        BigInt(a.total) + BigInt(b.total),
      );
      expect(variants.map((variant) => variant.stock)).toEqual(stock);
      const statement = (await (
        await request(
          "/wallets/me/transactions?type=REFUND",
          "GET",
          undefined,
          undefined,
          token,
        )
      ).json()) as {
        content: { amount: string; direction: string; reference: string }[];
      };
      expect(statement.content.map((row) => row.reference).sort()).toEqual(
        [a, b].map((order) => "RETURN-REFUND:" + order.id).sort(),
      );
      expect(statement.content.every((row) => row.direction === "IN")).toBe(
        true,
      );
      expect(bankingTrialBalance()).toBe("0");
    },
  );

  it.each(["shopper cancel", "seller reject"])(
    "keeps a paid order and its stock when %s cannot refund",
    async (action) => {
      const shopper = await login("0900000001");
      const result = await paidCheckout(shopper.accessToken);
      const order = getDB().orders.find(
        (entry) => entry.id === result.sellerOrders[0].id,
      )!;
      const variant = getDB()
        .products.flatMap((p) => p.variants)
        .find((v) => v.id === order.items[0].variantId)!;
      const reserved = variant.stock;
      const sellerIndex = getDB().sellers.findIndex(
        (seller) => seller.id === order.seller.id,
      );
      const seller = await login("091000000" + (sellerIndex + 1));
      const endpoint =
        action === "seller reject"
          ? "/seller/orders/" + order.id + "/reject"
          : "/me/orders/" + order.id + "/cancel";
      const actorToken =
        action === "seller reject" ? seller.accessToken : shopper.accessToken;
      const spy = vi
        .spyOn(paymentPort, "refund")
        .mockResolvedValueOnce({ ok: false, reason: "Refund unavailable" });
      try {
        const response = await request(
          endpoint,
          "POST",
          { reason: "Unavailable" },
          undefined,
          actorToken,
        );
        expect(response.status).toBe(409);
        expect((await response.json()).detail).toContain("Refund unavailable");
        expect(order.status).toBe("PAID");
        expect(variant.stock).toBe(reserved);
      } finally {
        spy.mockRestore();
      }
      const response = await request(
        endpoint,
        "POST",
        { reason: "Unavailable" },
        undefined,
        actorToken,
      );
      expect(response.status).toBe(200);
      expect(order.status).toBe("CANCELLED");
      expect(order.money.escrowStatus).toBe("REFUNDED");
      expect(order.timeline.at(-1)?.note).toContain(
        "Payment refunded to the shopper's wallet",
      );
      expect(variant.stock).toBe(reserved + 1);
      const statement = await (
        await request(
          "/wallets/me/transactions?type=REFUND",
          "GET",
          undefined,
          undefined,
          shopper.accessToken,
        )
      ).json();
      expect(statement.content).toEqual([
        expect.objectContaining({ amount: order.total, direction: "IN" }),
      ]);
    },
  );

  it.each([
    "intent",
    "shopper order",
    "admin order",
    "failed intent",
    "failed shopper order",
    "expiry",
    "failed expiry",
  ])("releases both reservations exactly once via %s", async (mode) => {
    const shopper = await login("0900000001");
    const token = shopper.accessToken;
    const variants = [
      getDB().products[1].variants[0],
      getDB().products[2].variants[0],
    ];
    const before = variants.map((variant) => variant.stock);
    const result = (await (await checkout(token)).json()) as CheckoutResult;
    const id = result.paymentIntent.id;
    const verify = () =>
      expect(variants.map((variant) => variant.stock)).toEqual(before);
    expect(variants.map((variant) => variant.stock)).toEqual(
      before.map((stock) => stock - 1),
    );
    if (mode.startsWith("failed")) {
      const response = await request(
        "/dev/payment-intents/" + id + "/simulate",
        "POST",
        { outcome: "FAILED" },
        undefined,
        token,
      );
      expect(response.status).toBe(200);
      expect(variants.map((variant) => variant.stock)).toEqual(
        before.map((stock) => stock - 1),
      );
    }
    const intentPath = "/payment-intents/" + id;
    const orderPath = "/me/orders/" + result.sellerOrders[0].id + "/cancel";
    if (mode.endsWith("expiry")) {
      getDB().intents.find((intent) => intent.id === id)!.expiresAt = new Date(
        Date.now() - 1,
      ).toISOString();
      const response = await request(
        intentPath,
        "GET",
        undefined,
        undefined,
        token,
      );
      expect((await response.json()).status).toBe("EXPIRED");
    } else if (mode === "admin order") {
      const admin = await login("admin");
      const response = await request(
        "/admin/marketplace-orders/" + result.sellerOrders[0].id + "/cancel",
        "POST",
        { reason: "Changed plans" },
        undefined,
        admin.accessToken,
      );
      expect(response.status).toBe(200);
    } else {
      const response = mode.endsWith("intent")
        ? await request(
            intentPath + "/cancel",
            "POST",
            undefined,
            undefined,
            token,
          )
        : await request(
            orderPath,
            "POST",
            { reason: "Changed plans" },
            undefined,
            token,
          );
      expect(response.status).toBe(200);
    }
    verify();
    const orders = getDB().orders.filter(
      (order) => order.parentOrderId === result.parentOrderId,
    );
    expect(orders.map((order) => order.status)).toEqual([
      "CANCELLED",
      "CANCELLED",
    ]);
    expect(
      (
        await request(
          intentPath + "/cancel",
          "POST",
          undefined,
          undefined,
          token,
        )
      ).status,
    ).toBe(409);
    expect(
      (await request(orderPath, "POST", { reason: "Again" }, undefined, token))
        .status,
    ).toBe(409);
    verify();
  });

  it("includes shipping in seeded, checkout and persisted seller net amounts", async () => {
    const shopper = await login("0900000001");
    await paidCheckout(shopper.accessToken);
    for (const order of getDB().orders) {
      const { gross, commission, vatOnCommission, net } = order.money;
      expect(BigInt(net)).toBe(
        BigInt(gross) +
          BigInt(order.shippingFee) -
          BigInt(commission) -
          BigInt(vatOnCommission),
      );
    }
    const order = getDB().orders[0];
    const net = order.money.net;
    order.money.net = (BigInt(net) - BigInt(order.shippingFee)).toString();
    saveDB();
    reloadCommerceDB();
    expect(getDB().orders[0].money.net).toBe(net);
  });

  it("agrees on low stock at the dashboard and inventory boundary", async () => {
    const seller = await login("0910000001");
    const products = getDB().products.filter(
      (product) => product.seller.id === getDB().sellers[0].id,
    );
    const [atLimit, aboveLimit, ...others] = products.flatMap(
      (product) => product.variants,
    );
    atLimit.stock = 5;
    aboveLimit.stock = 6;
    for (const variant of others) variant.stock = 10;
    const load = async (path: string) =>
      (
        await request(path, "GET", undefined, undefined, seller.accessToken)
      ).json();
    expect((await load("/seller/dashboard")).lowStockCount).toBe(1);
    expect(await load("/seller/inventory?lowStock=true")).toEqual([
      expect.objectContaining({ variantId: atLimit.id, available: 5 }),
    ]);
  });
});
