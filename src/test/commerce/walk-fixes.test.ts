import { beforeEach, describe, expect, it } from "vitest";
import { server } from "../setup";
import { commerceHandlers } from "../../mocks/commerce";
import { getDB, resetCommerceDB } from "../../mocks/commerce/db";
import { bankingHandlers, resetBanking } from "../../mocks/banking";

const call = (
  path: string,
  token: string,
  method = "GET",
  payload?: unknown,
  key?: string,
) =>
  fetch(new URL(`/api${path}`, location.origin), {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(key ? { "Idempotency-Key": key } : {}),
    },
    ...(payload ? { body: JSON.stringify(payload) } : {}),
  });

async function shopperToken() {
  const response = await call("/auth/login", "", "POST", {
    login: "0900000001",
    password: "demo123",
  });
  return ((await response.json()) as { accessToken: string }).accessToken;
}

async function quoteFor(token: string, productIndex: number) {
  const product = getDB().products[productIndex];
  await call("/cart/items", token, "POST", {
    variantId: product.variants[0].id,
    quantity: 1,
  });
  const cart = await (await call("/cart", token)).json();
  const quote = await (
    await call("/checkout/quote", token, "POST", {
      cartItemIds: [cart.groups[0].items[0].id],
    })
  ).json();
  return { product, cart, quote };
}

beforeEach(() => {
  resetBanking();
  resetCommerceDB();
  server.use(...bankingHandlers, ...commerceHandlers);
});

describe("UI walk fixes (TASK-071)", () => {
  it("W-1: quote walletAvailable is the real wallet balance, so a dear order exceeds it", async () => {
    const token = await shopperToken();
    const wallet = (await (await call("/wallets/me", token)).json()) as {
      availableBalance: string;
    };
    const { quote } = await quoteFor(token, 4); // dumbbells 1,690,000 > demo wallet
    expect(quote.walletAvailable).toBe(wallet.availableBalance);
    expect(quote.walletAvailable).not.toBe("10000000");
    expect(BigInt(quote.total)).toBeGreaterThan(BigInt(quote.walletAvailable));
  });

  it("W-2: /me/orders lists newest first", async () => {
    const token = await shopperToken();
    const page = (await (await call("/me/orders?size=100", token)).json()) as {
      content: { createdAt: string }[];
    };
    expect(page.content.length).toBeGreaterThan(2);
    const times = page.content.map((o) => o.createdAt);
    expect(times).toEqual([...times].sort().reverse());
  });

  it("W-9: seed orders carry the same delivery fee as new checkouts", () => {
    for (const order of getDB().orders) {
      expect(order.shippingFee).toBe("25000");
      expect(BigInt(order.total)).toBe(
        BigInt(order.money.gross) + BigInt(order.shippingFee),
      );
    }
  });

  it("W-9: seeded delivered orders have one Delivered record, not a carrier duplicate", () => {
    const delivered = getDB().orders.filter((o) => o.status === "DELIVERED");
    expect(delivered.length).toBeGreaterThan(0);
    for (const order of delivered) {
      const records =
        order.timeline.filter((t) => t.status === "DELIVERED").length +
        (order.shipment?.events.filter((e) => e.status === "DELIVERED")
          .length ?? 0);
      expect(records).toBe(1);
    }
  });

  it("W-9: the wallet statement shows the human order number, not COMMERCE-PAYMENT", async () => {
    const token = await shopperToken();
    const { product, cart } = await quoteFor(token, 2);
    const response = await call(
      "/checkout",
      token,
      "POST",
      {
        cartItemIds: [cart.groups[0].items[0].id],
        addressId: "address",
        shippingOptionIds: { [product.seller.id]: "standard" },
        paymentMethod: "WALLET",
      },
      "walk-pay",
    );
    const checkout = (await response.json()) as {
      paymentIntent: { orderNumber: string; status: string };
    };
    expect(checkout.paymentIntent.status).toBe("SUCCEEDED");
    const statement = (await (
      await call("/wallets/me/transactions?size=5", token)
    ).json()) as
      { content?: { reference: string }[] } | { reference: string }[];
    const rows = Array.isArray(statement)
      ? statement
      : (statement.content ?? []);
    const payment = rows.find(
      (r) => r.reference === checkout.paymentIntent.orderNumber,
    );
    expect(payment).toBeDefined();
    expect(rows.some((r) => r.reference.startsWith("COMMERCE-PAYMENT"))).toBe(
      false,
    );
  });

  it("TASK-074: shopper-readable facts for info cards come from the mock", async () => {
    const token = await shopperToken();
    const home = await (await call("/catalog/home", token)).json();
    expect(home.returnWindowDays).toBe(7);
    const detail = await (
      await call(`/catalog/products/${getDB().products[2].slug}`, token)
    ).json();
    expect(detail.returnWindowDays).toBe(7);
    const wallet = await (await call("/wallets/me", token)).json();
    expect(wallet.topUpTtlMinutes).toBeGreaterThan(0);
  });
});
