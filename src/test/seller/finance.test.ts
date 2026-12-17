import Big from "big.js";
import type { Payout, Finance } from "../../features/seller/finance/types";
import { beforeEach, describe, expect, it } from "vitest";
import { server } from "../setup";
import { commerceHandlers } from "../../mocks/commerce";
import { getDB, resetCommerceDB } from "../../mocks/commerce/db";
import { SELLER_USER_IDS } from "../../mocks/commerce/seed";
const call = (
  path: string,
  token?: string,
  method = "GET",
  payload?: unknown,
  key?: string,
) =>
  fetch(new URL(`/api${path}`, location.origin), {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(key ? { "Idempotency-Key": key } : {}),
    },
    ...(payload ? { body: JSON.stringify(payload) } : {}),
  });
beforeEach(() => {
  localStorage.setItem(
    "payment-banking-mock-v3",
    JSON.stringify({
      users: [
        {
          id: "a",
          phone: "0900000001",
          fullName: "Alice",
          roles: ["SHOPPER"],
          status: "ACTIVE",
        },
        {
          id: "b",
          phone: "0900000002",
          fullName: "Bob",
          roles: ["SHOPPER"],
          status: "ACTIVE",
        },
        ...SELLER_USER_IDS.map((id, i) => ({
          id,
          phone: `seller${i}`,
          fullName: "Seller",
          roles: ["SELLER_OWNER"],
          status: "ACTIVE",
        })),
      ],
      sessions: {
        a: "a",
        b: "b",
        s: SELLER_USER_IDS[0],
        t: SELLER_USER_IDS[1],
      },
      addresses: {},
    }),
  );
  resetCommerceDB();
  server.use(...commerceHandlers);
});
it("filters only the current shopper's orders by parent before paging", async () => {
  const order = getDB().orders.find((o) => o.ownerId === "phone:0900000001")!;
  const url = "/me/orders?parentOrderId=" + order.parentOrderId;
  expect((await (await call(url, "a")).json()).content).toMatchObject([
    { id: order.id },
  ]);
  expect((await (await call(url, "b")).json()).content).toEqual([]);
});

const read = async (path: string, token = "s") =>
  (await call(path, token)).json();
const finance = (): Promise<Finance> => read("/seller/finance");
const pay = (amount: string, key = "key", token = "s") =>
  call("/seller/payouts", token, "POST", { amount }, key);
const list = "/seller/finance/settlements";
const answer = (id: string, action = "reject", reason = "Account closed") =>
  call("/bank-sim/payouts/" + id + "/" + action, undefined, "POST", { reason });
describe("seller finance", () => {
  it("releases once, includes shipping and refunds and isolates history", async () => {
    const db = getDB();
    const o = db.orders.find(
      (o) => o.seller.id === db.sellers[0].id && o.status === "DELIVERED",
    )!;
    db.returns = [
      {
        ...db.returns[0],
        orderId: o.id,
        status: "REFUNDED",
        refundAmount: "1000",
      },
    ];
    const before = await read(list);
    for (let i = 0; i < 2; i++)
      await call("/dev/orders/complete-due?force=true", "s", "POST");
    const page = await read(list);
    expect(page.totalElements).toBe(before.totalElements + 1);
    const row = page.content.find(
      (r: { sellerOrderId: string }) => r.sellerOrderId === o.id,
    );
    expect(row.refunded).toBe("1000");
    expect(row.net).toBe(
      new Big(o.money.gross)
        .plus(o.shippingFee)
        .minus(row.commission)
        .minus(row.vat)
        .minus("1000")
        .toFixed(0),
    );
    expect((await read(list + "/" + row.id)).journalRef).toBeTruthy();
    expect((await call(list + "/" + row.id, "t")).status).toBe(404);
    expect((await read(list + "?to=2000-01-01")).content).toEqual([]);
  });
  it.each(["49999", "50000001", "1.5", "-50000", ""])(
    "rejects invalid amount %s",
    async (amount) => expect((await pay(amount)).status).toBe(422),
  );
  it("checks account, key, available funds and role", async () => {
    expect((await pay("50000", "key", "a")).status).toBe(403);
    expect(
      (await pay(new Big((await finance()).available).plus("1").toFixed(0)))
        .status,
    ).toBe(422);
    expect(
      (await call("/seller/payouts", "s", "POST", { amount: "50000" })).status,
    ).toBe(400);
    delete getDB().onboarding[getDB().sellers[0].id].steps.bank;
    expect((await pay("50000")).status).toBe(422);
  });
  it("reserves once at minimum, reconciles dashboard and reverses only once", async () => {
    const original = await finance();
    const [one, two] = await Promise.all([pay("50000"), pay("50000")]);
    expect(one.status).toBe(201);
    const p = await one.json();
    expect(await two.json()).toEqual(p);
    expect((await pay("50001")).status).toBe(409);
    expect((await read("/seller/payouts")).totalElements).toBe(1);
    const f = await finance();
    expect(f.inTransit).toBe("50000");
    expect(f.available).toBe(
      new Big(original.available).minus("50000").toFixed(0),
    );
    expect(await read("/seller/dashboard")).toMatchObject({
      walletBalance: f.available,
      pendingEscrow: f.pendingEscrow,
    });
    expect((await answer(p.id, "reject", " ")).status).toBe(422);
    expect((await answer(p.id)).status).toBe(200);
    expect((await answer(p.id, "accept")).status).toBe(409);
    expect(await finance()).toEqual(original);
  });
  it("requires OTP above threshold, then accepts exactly once", async () => {
    const initial = await finance();
    const p: Payout = await (await pay("2000001")).json();
    expect(p.status).toBe("REQUIRES_OTP");
    expect(await finance()).toEqual(initial);
    expect((await read("/bank-sim/payouts")).content).toEqual([]);
    const confirm = (code: string) =>
      call(
        "/seller/payouts/" + p.id + "/confirm",
        "s",
        "POST",
        { otpId: p.otpId, code },
        "otp",
      );
    expect((await confirm("000000")).status).toBe(422);
    expect(await finance()).toEqual(initial);
    expect((await confirm("123456")).status).toBe(200);
    expect((await confirm("123456")).status).toBe(200);
    expect((await finance()).inTransit).toBe(p.amount);
    expect((await answer(p.id, "accept")).status).toBe(200);
    expect((await answer(p.id)).status).toBe(409);
    expect((await finance()).inTransit).toBe("0");
    expect((await finance()).available).toBe(
      new Big(initial.available).minus(p.amount).toFixed(0),
    );
  });
});

it("rechecks funds at confirmation and allows the threshold without OTP", async () => {
  const initial = await finance();
  const p: Payout = await (await pay(initial.available)).json();
  expect((await (await pay("2000000", "other")).json()).status).toBe(
    "PROCESSING",
  );
  expect(
    (
      await call(
        "/seller/payouts/" + p.id + "/confirm",
        "s",
        "POST",
        { otpId: p.otpId, code: "123456" },
        "otp",
      )
    ).status,
  ).toBe(422);
  expect((await finance()).inTransit).toBe("2000000");
});
it("masks the account and never exposes a shopper's raw phone on seller orders", async () => {
  const db = getDB();
  const bank = db.onboarding[db.sellers[0].id].steps.bank!;
  const f = await finance();
  expect(f.bankAccount?.accountNumberMasked).toContain(
    bank.accountNumber.slice(-4),
  );
  expect(JSON.stringify(f)).not.toContain(bank.accountNumber);
  const order = db.orders.find((o) => o.seller.id === db.sellers[0].id)!;
  const detail = await read("/seller/orders/" + order.id);
  expect(detail.shippingAddress.phone).toBe(order.buyer.maskedPhone);
  expect(detail).not.toHaveProperty("ownerId");
});
