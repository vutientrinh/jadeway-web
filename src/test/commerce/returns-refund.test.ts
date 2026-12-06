import { beforeEach, describe, expect, it } from "vitest";
import { server } from "../setup";
import { commerceHandlers } from "../../mocks/commerce";
import { adminMarketplaceHandlers } from "../../mocks/admin-marketplace";
import { resetAdminMarketplace } from "../../mocks/admin-marketplace";
import { getDB, resetCommerceDB } from "../../mocks/commerce/db";
import {
  bankingHandlers,
  bankingTrialBalance,
  resetBanking,
} from "../../mocks/banking";
import type {
  Returnable,
  ReturnDetail,
  SellerReturnDetail,
  ShopperOrder,
} from "../../features/commerce/types";
import type { StoredReturn } from "../../mocks/commerce/returns";

const call = (path: string, token: string, method = "GET", payload?: unknown) =>
  fetch(new URL(`/api${path}`, location.origin), {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(method === "POST" ? { "Idempotency-Key": crypto.randomUUID() } : {}),
    },
    ...(payload ? { body: JSON.stringify(payload) } : {}),
  });
async function login(phone: string) {
  const response = await call("/auth/login", "", "POST", {
    login: phone,
    password: "demo123",
  });
  return ((await response.json()) as { accessToken: string }).accessToken;
}

beforeEach(() => {
  localStorage.clear();
  resetBanking();
  resetCommerceDB();
  resetAdminMarketplace();
  server.use(
    ...bankingHandlers,
    ...commerceHandlers,
    ...adminMarketplaceHandlers,
  );
});

describe("wallet refund through the seller confirm-received handler", () => {
  it("credits the shopper wallet once and marks the return REFUNDED", async () => {
    const shopper = await login("0900000001");
    const balance = async () =>
      Number(
        (
          (await (await call("/wallets/me", shopper)).json()) as {
            availableBalance: string;
          }
        ).availableBalance,
      );
    const order = (
      (await (await call("/me/orders?status=TO_CONFIRM", shopper)).json()) as {
        content: ShopperOrder[];
      }
    ).content[0];
    const info = (await (
      await call(`/me/orders/${order.id}/returnable`, shopper)
    ).json()) as Returnable;
    const created = (await (
      await call("/me/returns", shopper, "POST", {
        orderId: order.id,
        items: [{ orderItemId: info.items[0].orderItemId, quantity: 1 }],
        reason: "DAMAGED",
        comment: "Cracked",
        photos: [],
        refundTo: "WALLET",
      })
    ).json()) as ReturnDetail;
    const stored = ((getDB().returns ?? []) as StoredReturn[]).find(
      (r) => r.id === created.id,
    )!;
    const sellerIndex = getDB().sellers.findIndex(
      (s) => s.id === stored.sellerId,
    );
    const seller = await login(`091000000${sellerIndex + 1}`);

    await call(`/seller/returns/${created.id}/approve`, seller, "POST", {});
    const before = await balance();
    const done = (await (
      await call(
        `/seller/returns/${created.id}/confirm-received`,
        seller,
        "POST",
      )
    ).json()) as SellerReturnDetail;

    expect(done.status).toBe("REFUNDED");
    expect(done.refund?.journalRef).toBe(`RETURN-REFUND:${created.id}`);
    expect(await balance()).toBe(before + Number(created.refundAmount));
    // a repeat is rejected by the state machine and never credits again
    expect(
      (
        await call(
          `/seller/returns/${created.id}/confirm-received`,
          seller,
          "POST",
        )
      ).status,
    ).toBe(409);
    expect(await balance()).toBe(before + Number(created.refundAmount));
    expect(bankingTrialBalance()).toBe("0");
    const statement = (await (
      await call("/wallets/me/transactions?type=REFUND", shopper)
    ).json()) as { content: { amount: string }[] };
    expect(statement.content[0].amount).toBe(created.refundAmount);
  });
});
