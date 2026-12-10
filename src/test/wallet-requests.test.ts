import { beforeEach, describe, expect, it } from "vitest";
import type { Tokens } from "../features/banking/types";
import { bankingHandlers, resetBanking } from "../mocks/banking";
import { commerceHandlers } from "../mocks/commerce";
import { resetCommerceDB } from "../mocks/commerce/db";
import type { MoneyRequestView } from "../mocks/banking";
import { server } from "./setup";

const url = (path: string) => new URL(`/api${path}`, window.location.origin);
let token = "";
let keyCount = 0;
async function call(path: string, body?: unknown, key?: string) {
  return fetch(url(path), {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(key ? { "Idempotency-Key": key } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
async function signIn(login: string) {
  token = "";
  const res = await call("/auth/login", { login, password: "demo123" });
  token = ((await res.json()) as Tokens).accessToken;
}
async function userId(phone: string) {
  await signIn(phone);
  return ((await (await call("/me")).json()) as { id: string }).id;
}
const ask = (fromUserId: string, amount: string, note = "") =>
  call("/wallets/me/requests", { fromUserId, amount, note }, `k-${++keyCount}`);

let an = "";
let mai = "";
beforeEach(async () => {
  localStorage.clear();
  sessionStorage.clear();
  resetBanking();
  resetCommerceDB();
  server.use(...bankingHandlers, ...commerceHandlers);
  an = await userId("0900000001");
  mai = await userId("0900000002");
});

describe("wallet requests mock", () => {
  it("creates an outgoing request and shows it as incoming to the payer", async () => {
    await signIn("0900000001");
    const res = await ask(mai, "50000", "Lunch");
    expect(res.status).toBe(201);
    const created = (await res.json()) as MoneyRequestView;
    expect(created).toMatchObject({
      direction: "OUTGOING",
      status: "PENDING",
      amount: "50000",
      note: "Lunch",
    });
    expect(created.counterparty.userId).toBe(mai);
    expect(created.counterparty.phone).toBeUndefined();
    expect(created.counterparty.maskedPhone).toContain("*");

    await signIn("0900000002");
    const inbox = (await (
      await call("/wallets/me/requests?direction=INCOMING")
    ).json()) as MoneyRequestView[];
    expect(inbox).toHaveLength(1);
    expect(inbox[0]).toMatchObject({ id: created.id, direction: "INCOMING" });
    expect(inbox[0].counterparty).toMatchObject({
      userId: an,
      phone: "0900000001",
    });
    expect(
      (await (
        await call("/wallets/me/requests?direction=OUTGOING")
      ).json()) as unknown[],
    ).toHaveLength(0);
    expect((await call("/wallets/me/requests?direction=SIDEWAYS")).status).toBe(
      400,
    );
  });

  it("is idempotent per key and rejects a changed body", async () => {
    await signIn("0900000001");
    const body = { fromUserId: mai, amount: "1000", note: "" };
    const a = await call("/wallets/me/requests", body, "same");
    const b = await call("/wallets/me/requests", body, "same");
    expect(b.status).toBe(201);
    expect(((await b.json()) as MoneyRequestView).id).toBe(
      ((await a.json()) as MoneyRequestView).id,
    );
    expect(
      (await call("/wallets/me/requests", { ...body, amount: "2000" }, "same"))
        .status,
    ).toBe(409);
    expect(
      (await (await call("/wallets/me/requests")).json()) as unknown[],
    ).toHaveLength(1);
    expect((await call("/wallets/me/requests", body)).status).toBe(400);
  });

  it("validates amount, person and self-requests", async () => {
    await signIn("0900000001");
    for (const amount of ["0", "-5", "10.5", "abc", ""])
      expect((await ask(mai, amount)).status, amount).toBe(400);
    expect((await ask(mai, "1000", "x".repeat(141))).status).toBe(400);
    expect((await ask("nobody", "1000")).status).toBe(404);
    expect((await ask(an, "1000")).status).toBe(422);
    token = "";
    expect((await call("/wallets/me/requests")).status).toBe(401);
  });

  it("lets only the payer accept or decline and only the requester cancel", async () => {
    await signIn("0900000001");
    const first = (await (await ask(mai, "1000")).json()) as MoneyRequestView;
    const second = (await (await ask(mai, "2000")).json()) as MoneyRequestView;
    const third = (await (await ask(mai, "3000")).json()) as MoneyRequestView;
    expect(
      (await call(`/wallets/me/requests/${first.id}/accept`, {})).status,
    ).toBe(404);
    expect(
      (await call(`/wallets/me/requests/${first.id}/cancel`, {})).status,
    ).toBe(200);
    expect(
      (await call(`/wallets/me/requests/${first.id}/cancel`, {})).status,
    ).toBe(409);

    await signIn("0900000002");
    expect(
      (await call(`/wallets/me/requests/${second.id}/cancel`, {})).status,
    ).toBe(404);
    const accepted = (await (
      await call(`/wallets/me/requests/${second.id}/accept`, {})
    ).json()) as MoneyRequestView;
    expect(accepted).toMatchObject({
      status: "ACCEPTED",
      direction: "INCOMING",
    });
    expect(
      (await call(`/wallets/me/requests/${second.id}/decline`, {})).status,
    ).toBe(409);
    expect(
      (
        (await (
          await call(`/wallets/me/requests/${third.id}/decline`, {})
        ).json()) as MoneyRequestView
      ).status,
    ).toBe("DECLINED");
    expect((await call("/wallets/me/requests/nope/accept", {})).status).toBe(
      404,
    );

    // The requester sees the same final status, and no money moved.
    await signIn("0900000001");
    const mine = (await (
      await call("/wallets/me/requests")
    ).json()) as MoneyRequestView[];
    expect(mine.map((r) => r.status).sort()).toEqual([
      "ACCEPTED",
      "CANCELLED",
      "DECLINED",
    ]);
    const wallet = (await (await call("/wallets/me")).json()) as {
      ledgerBalance: string;
    };
    expect(wallet.ledgerBalance).toBe("1000000");
  });

  it("adds a notification for the payer pointing at the inbox", async () => {
    await signIn("0900000001");
    await ask(mai, "50000");
    await signIn("0900000002");
    const page = (await (await call("/me/notifications?size=50")).json()) as {
      content: { kind: string; href: string; body: string }[];
    };
    const item = page.content.find((n) => n.href === "/wallet/request");
    expect(item).toMatchObject({ kind: "WALLET" });
    expect(item?.body).toContain("50000");
    await signIn("0900000001");
    const mine = (await (await call("/me/notifications?size=50")).json()) as {
      content: { href: string }[];
    };
    expect(mine.content.some((n) => n.href === "/wallet/request")).toBe(false);
  });
});
