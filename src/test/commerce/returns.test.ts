import { beforeEach, describe, expect, it } from "vitest";
import { server } from "../setup";
import { commerceHandlers } from "../../mocks/commerce";
import { adminMarketplaceHandlers } from "../../mocks/admin-marketplace";
import { resetAdminMarketplace } from "../../mocks/admin-marketplace";
import { getDB, resetCommerceDB } from "../../mocks/commerce/db";
import { bankingHandlers, resetBanking } from "../../mocks/banking";
import { paymentPort } from "../../mocks/commerce/paymentPort";
import type {
  AdminReturnDetail,
  ReturnDetail,
  Returnable,
  SellerReturnDetail,
  ShopperOrder,
} from "../../features/commerce/types";
import type { StoredReturn } from "../../mocks/commerce/returns";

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
async function login(phone: string) {
  const response = await call("/auth/login", "", "POST", {
    login: phone,
    password: "demo123",
  });
  expect(response.status).toBe(200);
  return ((await response.json()) as { accessToken: string }).accessToken;
}
const dbReturns = () => (getDB().returns ?? []) as StoredReturn[];
const sellerPhone = (sellerId: string) =>
  `091000000${getDB().sellers.findIndex((s) => s.id === sellerId) + 1}`;
let shopper: string;
let deliveredOrder: ShopperOrder;
beforeEach(async () => {
  localStorage.clear();
  resetBanking();
  resetCommerceDB();
  resetAdminMarketplace();
  server.use(
    ...bankingHandlers,
    ...commerceHandlers,
    ...adminMarketplaceHandlers,
  );
  shopper = await login("0900000001");
  const orders = (await (
    await call("/me/orders?status=TO_CONFIRM", shopper)
  ).json()) as { content: ShopperOrder[] };
  deliveredOrder = orders.content[0];
});
async function create(
  overrides: Record<string, unknown> = {},
  key: string = crypto.randomUUID(),
) {
  const info = (await (
    await call(`/me/orders/${deliveredOrder.id}/returnable`, shopper)
  ).json()) as Returnable;
  return call(
    "/me/returns",
    shopper,
    "POST",
    {
      orderId: deliveredOrder.id,
      items: [{ orderItemId: info.items[0].orderItemId, quantity: 1 }],
      reason: "DAMAGED",
      comment: "Cracked on arrival",
      photos: [],
      refundTo: "WALLET",
      ...overrides,
    },
    key,
  );
}

describe("returns seed", () => {
  it("holds a return in every status and a returnable delivered order per shopper", () => {
    const statuses = new Set(dbReturns().map((r) => r.status));
    for (const status of [
      "REQUESTED",
      "APPROVED",
      "REJECTED",
      "DISPUTED",
      "REFUNDED",
      "CLOSED",
    ])
      expect(statuses.has(status as never)).toBe(true);
    expect(deliveredOrder.actions).toContain("RETURN");
    expect(
      dbReturns().find((r) => r.status === "REQUESTED")?.sellerDeadline,
    ).toBeTruthy();
  });
});

describe("return creation", () => {
  it("creates a REQUESTED return and moves the seller order to RETURN_REQUESTED", async () => {
    const response = await create();
    expect(response.status).toBe(201);
    const created = (await response.json()) as ReturnDetail;
    expect(created.status).toBe("REQUESTED");
    expect(created.returnNumber).toMatch(/^RET-\d{6}-\d{4}$/);
    expect(created.actions).toEqual(["CANCEL", "MESSAGE"]);
    // Items only: the delivery fee stays with the order (same as new checkouts).
    expect(created.refundAmount).toBe(
      getDB().orders.find((o) => o.id === deliveredOrder.id)!.money.gross,
    );
    expect(created.sellerDeadline).toBeTruthy();
    const order = (await (
      await call(`/me/orders/${deliveredOrder.id}`, shopper)
    ).json()) as ShopperOrder;
    expect(order.status).toBe("RETURN_REQUESTED");
    expect(order.actions).not.toContain("RETURN");
    expect(order.returnId).toBe(created.id);
  });

  it("returns the first result for a repeated idempotency key and 409 for a changed body", async () => {
    const first = (await (await create({}, "same")).json()) as ReturnDetail;
    const again = await create({}, "same");
    expect(again.status).toBe(201);
    expect(((await again.json()) as ReturnDetail).id).toBe(first.id);
    expect(
      dbReturns().filter((r) => r.orderId === deliveredOrder.id),
    ).toHaveLength(1);
    expect((await create({ comment: "different" }, "same")).status).toBe(409);
  });

  it("requires an idempotency key", async () => {
    const response = await call("/me/returns", shopper, "POST", {
      orderId: deliveredOrder.id,
    });
    expect(response.status).toBe(400);
  });

  it("rejects a quantity above the remaining quantity, no items and bad input", async () => {
    const info = (await (
      await call(`/me/orders/${deliveredOrder.id}/returnable`, shopper)
    ).json()) as Returnable;
    const line = info.items[0].orderItemId;
    expect(
      (await create({ items: [{ orderItemId: line, quantity: 2 }] })).status,
    ).toBe(422);
    expect((await create({ items: [] })).status).toBe(422);
    expect(
      (await create({ items: [{ orderItemId: "nope", quantity: 1 }] })).status,
    ).toBe(422);
    expect((await create({ reason: "BORED" })).status).toBe(422);
    expect((await create({ photos: Array(6).fill("a.jpg") })).status).toBe(422);
    expect((await create({ refundTo: "CASH" })).status).toBe(422);
  });

  it("blocks a second return once the quantity is used and lifts it after cancel", async () => {
    const first = (await (await create()).json()) as ReturnDetail;
    const second = await create();
    expect(second.status).toBe(422);
    await call(`/me/returns/${first.id}/cancel`, shopper, "POST");
    const info = (await (
      await call(`/me/orders/${deliveredOrder.id}/returnable`, shopper)
    ).json()) as Returnable;
    expect(info.eligible).toBe(true);
    expect(info.items[0].maxQuantity).toBe(1);
  });

  it("closes the window after 7 days", async () => {
    const order = getDB().orders.find((o) => o.id === deliveredOrder.id)!;
    const delivered = order.timeline.find((t) => t.status === "DELIVERED")!;
    delivered.at = new Date(Date.now() - 8 * 86400000).toISOString();
    const info = (await (
      await call(`/me/orders/${deliveredOrder.id}/returnable`, shopper)
    ).json()) as Returnable;
    expect(info.eligible).toBe(false);
    expect(info.reason).toMatch(/window/i);
    expect((await create()).status).toBe(422);
    const view = (await (
      await call(`/me/orders/${deliveredOrder.id}`, shopper)
    ).json()) as ShopperOrder;
    expect(view.actions).not.toContain("RETURN");
  });

  it("is not returnable before delivery", async () => {
    const shipped = (await (
      await call("/me/orders?status=SHIPPING", shopper)
    ).json()) as { content: ShopperOrder[] };
    const info = (await (
      await call(`/me/orders/${shipped.content[0].id}/returnable`, shopper)
    ).json()) as Returnable;
    expect(info.eligible).toBe(false);
  });

  it("does not expose another shopper's order or return", async () => {
    const other = await login("0900000002");
    expect(
      (await call(`/me/orders/${deliveredOrder.id}/returnable`, other)).status,
    ).toBe(404);
    const mine = dbReturns().find((r) => r.ownerId.endsWith("0001"))!;
    expect((await call(`/me/returns/${mine.id}`, other)).status).toBe(404);
  });
});

describe("return state machine", () => {
  const find = (status: StoredReturn["status"]) =>
    dbReturns().find((r) => r.status === status)!;
  async function sellerFor(r: StoredReturn) {
    return login(sellerPhone(r.sellerId));
  }

  it("REQUESTED -> APPROVED -> received -> REFUNDED, refund once, order REFUNDED", async () => {
    const created = (await (await create()).json()) as ReturnDetail;
    const stored = dbReturns().find((r) => r.id === created.id)!;
    const seller = await sellerFor(stored);
    const approve = await call(
      `/seller/returns/${created.id}/approve`,
      seller,
      "POST",
      { note: "Send it back" },
    );
    expect(((await approve.json()) as SellerReturnDetail).status).toBe(
      "APPROVED",
    );
    const received = await call(
      `/seller/returns/${created.id}/confirm-received`,
      seller,
      "POST",
    );
    const done = (await received.json()) as SellerReturnDetail;
    expect(done.status).toBe("REFUNDED");
    expect(done.refund?.status).toBe("SUCCEEDED");
    expect(done.timeline.map((t) => t.status)).toEqual([
      "REQUESTED",
      "APPROVED",
      "RECEIVED",
      "REFUNDED",
    ]);
    const order = getDB().orders.find((o) => o.id === deliveredOrder.id)!;
    expect(order.status).toBe("REFUNDED");
    expect(
      (
        await call(
          `/seller/returns/${created.id}/confirm-received`,
          seller,
          "POST",
        )
      ).status,
    ).toBe(409);
  });

  it("seller can reject only with a reason, then the shopper escalates and support decides", async () => {
    const created = (await (await create()).json()) as ReturnDetail;
    const stored = dbReturns().find((r) => r.id === created.id)!;
    const seller = await sellerFor(stored);
    expect(
      (await call(`/seller/returns/${created.id}/reject`, seller, "POST", {}))
        .status,
    ).toBe(422);
    const rejected = (await (
      await call(`/seller/returns/${created.id}/reject`, seller, "POST", {
        reason: "Used",
      })
    ).json()) as SellerReturnDetail;
    expect(rejected.status).toBe("REJECTED");
    expect(rejected.rejectionReason).toBe("Used");
    expect(getDB().orders.find((o) => o.id === deliveredOrder.id)!.status).toBe(
      "RETURN_REQUESTED",
    );
    expect(
      (await call(`/me/returns/${created.id}/escalate`, shopper, "POST", {}))
        .status,
    ).toBe(422);
    const disputed = (await (
      await call(`/me/returns/${created.id}/escalate`, shopper, "POST", {
        note: "Not used at all",
      })
    ).json()) as ReturnDetail;
    expect(disputed.status).toBe("DISPUTED");
    expect(disputed.dispute?.note).toBe("Not used at all");
    expect(disputed.actions).toEqual(["MESSAGE"]);

    const admin = await login("admin");
    const finance = await login("finance");
    expect(
      (
        await call(`/admin/returns/${created.id}/decide`, finance, "POST", {
          outcome: "REFUND",
          note: "x",
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await call(`/admin/returns/${created.id}/decide`, admin, "POST", {
          outcome: "REFUND",
        })
      ).status,
    ).toBe(400);
    const decided = (await (
      await call(`/admin/returns/${created.id}/decide`, admin, "POST", {
        outcome: "REFUND",
        note: "Buyer is right",
      })
    ).json()) as AdminReturnDetail;
    expect(decided.status).toBe("REFUNDED");
    expect(decided.dispute?.outcome).toBe("REFUND");
    expect(decided.customer.name).toBeTruthy();
    expect(getDB().orders.find((o) => o.id === deliveredOrder.id)!.status).toBe(
      "REFUNDED",
    );
    const audit = (await (
      await call("/admin/marketplace-audit", admin)
    ).json()) as { action: string }[];
    expect(audit.some((a) => a.action === "return.decide")).toBe(true);
    expect(
      (
        await call(`/admin/returns/${created.id}/decide`, admin, "POST", {
          outcome: "RELEASE",
          note: "again",
        })
      ).status,
    ).toBe(409);
  });

  it("RELEASE closes the return and returns the order to DELIVERED", async () => {
    const disputed = find("DISPUTED");
    const admin = await login("admin");
    const closed = (await (
      await call(`/admin/returns/${disputed.id}/decide`, admin, "POST", {
        outcome: "RELEASE",
        note: "Seller is right",
      })
    ).json()) as AdminReturnDetail;
    expect(closed.status).toBe("CLOSED");
    expect(closed.refund).toBeUndefined();
    expect(getDB().orders.find((o) => o.id === disputed.orderId)!.status).toBe(
      "DELIVERED",
    );
  });

  it("allows cancel only in REQUESTED and escalate only in REJECTED", async () => {
    const approved = find("APPROVED");
    const refunded = find("REFUNDED");
    const requested = find("REQUESTED");
    const shopperOf = async (r: StoredReturn) =>
      login(`090000000${r.ownerId.slice(-1)}`);
    const t1 = await shopperOf(approved);
    expect(
      (await call(`/me/returns/${approved.id}/cancel`, t1, "POST")).status,
    ).toBe(409);
    expect(
      (
        await call(`/me/returns/${requested.id}/escalate`, t1, "POST", {
          note: "x",
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await call(`/me/returns/${refunded.id}/messages`, t1, "POST", {
          text: "hi",
        })
      ).status,
    ).toBe(409);
    const cancelled = (await (
      await call(
        `/me/returns/${requested.id}/cancel`,
        await shopperOf(requested),
        "POST",
      )
    ).json()) as ReturnDetail;
    expect(cancelled.status).toBe("CANCELLED");
    expect(cancelled.actions).toEqual([]);
    expect(getDB().orders.find((o) => o.id === requested.orderId)!.status).toBe(
      "DELIVERED",
    );
  });

  it("auto-approves after the 48 h seller deadline (dev endpoint and lazy sweep)", async () => {
    const created = (await (await create()).json()) as ReturnDetail;
    const expired = (await (
      await call(`/dev/returns/${created.id}/expire-deadline`, shopper, "POST")
    ).json()) as ReturnDetail;
    expect(expired.status).toBe("APPROVED");
    expect(expired.timeline.at(-1)?.actor).toBe("SYSTEM");
    const requested = find("REQUESTED");
    requested.sellerDeadline = new Date(Date.now() - 1000).toISOString();
    const token = await login(`090000000${requested.ownerId.slice(-1)}`);
    const detail = (await (
      await call(`/me/returns/${requested.id}`, token)
    ).json()) as ReturnDetail;
    expect(detail.status).toBe("APPROVED");
  });

  it("exchanges messages and enforces seller ownership", async () => {
    const created = (await (await create()).json()) as ReturnDetail;
    const stored = dbReturns().find((r) => r.id === created.id)!;
    const seller = await sellerFor(stored);
    await call(`/me/returns/${created.id}/messages`, shopper, "POST", {
      text: "Photos attached",
    });
    const reply = (await (
      await call(`/seller/returns/${created.id}/messages`, seller, "POST", {
        text: "Thanks",
      })
    ).json()) as SellerReturnDetail;
    expect(reply.messages.map((m) => m.from)).toEqual(["SHOPPER", "SELLER"]);
    expect(reply.buyer).toBeTruthy();
    expect(reply.buyer).not.toMatch(/\d{7}/);
    const otherSeller = await login(
      `091000000${((getDB().sellers.findIndex((s) => s.id === stored.sellerId) + 1) % 3) + 1}`,
    );
    expect(
      (await call(`/seller/returns/${created.id}`, otherSeller)).status,
    ).toBe(404);
    expect(
      (await call(`/me/returns/${created.id}/messages`, shopper, "POST", {}))
        .status,
    ).toBe(422);
  });

  it("filters shopper, seller and admin lists", async () => {
    const open = (await (
      await call("/me/returns?status=OPEN", shopper)
    ).json()) as { content: { status: string }[] };
    expect(open.content.length).toBeGreaterThan(0);
    expect(
      open.content.every((r) =>
        ["REQUESTED", "APPROVED", "REJECTED", "DISPUTED"].includes(r.status),
      ),
    ).toBe(true);
    const done = (await (
      await call("/me/returns?status=DONE", shopper)
    ).json()) as { content: { status: string }[] };
    expect(
      done.content.every((r) =>
        ["REFUNDED", "CLOSED", "CANCELLED"].includes(r.status),
      ),
    ).toBe(true);
    expect((await call("/me/returns?status=WHAT", shopper)).status).toBe(400);
    const admin = await login("admin");
    const disputed = (await (
      await call("/admin/returns?status=DISPUTED", admin)
    ).json()) as { content: { customer: { name: string } }[] };
    expect(disputed.content.length).toBeGreaterThan(0);
    expect(disputed.content[0].customer.name).toBeTruthy();
    const target = find("REQUESTED");
    const seller = await sellerFor(target);
    const toDecide = (await (
      await call("/seller/returns?status=TO_DECIDE", seller)
    ).json()) as { content: { id: string; buyer: string }[] };
    expect(toDecide.content.some((r) => r.id === target.id)).toBe(true);
  });
});

describe("payment port refund", () => {
  it("refunds a positive amount and refuses a zero or fractional amount", async () => {
    const ok = await paymentPort.refund("phone:0900000001", "125000", {
      returnId: "r1",
      sellerOrderId: "o1",
    });
    expect(ok.ok).toBe(true);
    for (const amount of ["0", "10.5", "-5"])
      expect(
        (
          await paymentPort.refund("phone:0900000001", amount, {
            returnId: "r1",
            sellerOrderId: "o1",
          })
        ).ok,
      ).toBe(false);
  });
});
