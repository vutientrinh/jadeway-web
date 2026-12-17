import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../app/App";
import { request, setSession } from "../features/banking/client";
import type { Tokens } from "../features/banking/types";
import { Send, Statement } from "../features/banking/Wallet";
import { resetBanking, setBankingTierForTest } from "../mocks/banking";
import { resetCommerceDB } from "../mocks/commerce/db";
import { resetDB } from "../mocks/db";
import { handlers } from "../mocks/handlers";
import { server } from "./setup";

function RouterProbe() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output data-testid="location">{pathname + search}</output>
      <button type="button" onClick={() => navigate(-1)}>
        Browser back
      </button>
    </>
  );
}

async function signIn(login = "0900000001") {
  const response = await fetch(
    new URL("/api/auth/login", window.location.origin),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ login, password: "demo123" }),
    },
  );
  const tokens = (await response.json()) as Tokens;
  setSession(tokens);
  return tokens.user;
}

async function openSignedIn(path: string, login?: string) {
  await signIn(login);
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <RouterProbe />
    </MemoryRouter>,
  );
}

async function openSend(tier: number) {
  const user = await signIn();
  setBankingTierForTest(user.id, tier);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <Send />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  resetDB();
  resetBanking();
  resetCommerceDB();
  server.use(...handlers);
});

import { parsePayment, paymentLink } from "../features/banking/paymentLink";
const T = { timeout: 10000 };

describe("shopper gaps", () => {
  it("rejects invalid QR and external or ambiguous links", () => {
    const raw = "PAYMENT:" + crypto.randomUUID();
    for (const bad of [
      "",
      raw + "|amount=-1",
      raw + "|amount=0",
      raw + "|amount=1.5",
      raw + "|note=%00",
      raw + "|note=%xx",
      paymentLink(raw) + "&pay=x",
      paymentLink(raw).replace(location.origin, "https://example.com"),
    ])
      expect(parsePayment(bad)).toBeNull();
    expect(
      parsePayment(paymentLink(raw + "|amount=1000|note=For%20lunch")),
    ).toMatchObject({ amount: "1000", note: "For lunch" });
  });
  it("prefills Send and still requires review", async () => {
    const other = await signIn("0900000002");
    const path = new URL(
      paymentLink("PAYMENT:" + other.id + "|amount=10000|note=Lunch"),
    );
    await openSignedIn(path.pathname + path.search);
    await userEvent.click(
      await screen.findByRole("button", { name: "Continue" }, T),
    );
    expect(screen.getByLabelText("Amount (VND)")).toHaveValue("10,000");
    expect(screen.getByLabelText("Amount (VND)")).toBeDisabled();
    expect(screen.getByLabelText("Note")).toHaveValue("Lunch");
    await userEvent.click(
      screen.getByRole("button", { name: "Review transfer" }),
    );
    expect(
      await screen.findByRole("button", { name: "Send money" }),
    ).toBeEnabled();
  });
  it("finds a pasted QR and filters transfers by contact", async () => {
    const recipient = await signIn("0900000002");
    await signIn();
    await request("/wallets/me/transfers", {
      method: "POST",
      headers: { "Idempotency-Key": crypto.randomUUID() },
      body: JSON.stringify({ recipientUserId: recipient.id, amount: "10000" }),
    });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/wallet/send"]}>
          <Routes>
            <Route path="/wallet/send" element={<Send />} />
            <Route path="/wallet/statement" element={<Statement />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const user = userEvent.setup();
    const field = await screen.findByLabelText("Recipient phone", {}, T);
    await user.click(field);
    await user.paste("PAYMENT:" + recipient.id + "|amount=10000");
    await user.click(screen.getByRole("button", { name: "Find recipient" }));
    expect(
      await screen.findByRole("button", { name: "Continue" }),
    ).toBeVisible();
    await user.click(await screen.findByRole("link", { name: /History with/ }));
    expect(await screen.findByText(/TR-/)).toBeVisible();
    expect(screen.queryByText(/SEED-/)).toBeNull();
  });
  it("suppresses print in tests", async () => {
    const print = vi.spyOn(window, "print").mockImplementation(() => {});
    await openSignedIn("/wallet/statement");
    const button = await screen.findByRole(
      "button",
      { name: "Save as PDF" },
      T,
    );
    await waitFor(() => expect(button).toBeEnabled());
    await userEvent.click(button);
    await waitFor(() => expect(button).toBeEnabled());
    expect(print).not.toHaveBeenCalled();
    print.mockRestore();
  });
  it("shows the posted balance", async () => {
    server.use(
      http.get("*/api/top-ups/posted", () =>
        HttpResponse.json({
          status: "COMPLETED",
          amount: "20000",
          balanceAfter: "1020000",
          reference: "TOP",
          qrPayload: "TOP",
        }),
      ),
    );
    await openSignedIn("/wallet/top-up/posted");
    expect(await screen.findByText(/New balance/, {}, T)).toHaveTextContent(
      "1,020,000",
    );
  });
  it("shows masked sender and image download", async () => {
    server.use(
      http.get("*/api/wallets/me/transactions/receipt", () =>
        HttpResponse.json({
          status: "COMPLETED",
          amount: "20000",
          reference: "TR",
          createdAt: new Date().toISOString(),
        }),
      ),
    );
    await openSignedIn("/wallet/receipt/receipt");
    expect(await screen.findByText("******0001", {}, T)).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Download image" }),
    ).toBeVisible();
  });
  it("shows ledger entries and an order link", async () => {
    server.use(
      http.get("*/api/wallets/me/transactions/entry", () =>
        HttpResponse.json({
          type: "REFUND",
          orderId: "order",
          amount: "20000",
          balanceAfter: "20000",
          status: "COMPLETED",
          timeline: [],
          lines: [{ accountName: "Escrow", debit: "20000", credit: "0" }],
        }),
      ),
    );
    await openSignedIn("/wallet/tx/entry");
    expect(await screen.findByText("Escrow", {}, T)).toBeVisible();
    expect(screen.getByRole("link", { name: "View order" })).toHaveAttribute(
      "href",
      "/me/orders/order",
    );
  });
});
describe("info cards beside narrow forms (TASK-074 phase 1)", () => {
  it("top-up shows the steps and the limits from the wallet", async () => {
    await openSignedIn("/wallet/top-up");
    expect(await screen.findByText("How top-up works", {}, T)).toBeVisible();
    expect(screen.getByText(/Create a VietQR/)).toBeVisible();
    expect(await screen.findByText("Code valid for", {}, T)).toBeVisible();
    const limit = screen.getByText("You can add up to").parentElement!;
    expect(within(limit).getByText(/4,000,000/)).toBeVisible();
  });
  it("prefills a whole amount and catches a known cap before submitting", async () => {
    await openSignedIn("/wallet/top-up?amount=04000001");
    expect(await screen.findByLabelText("Amount (VND)", {}, T)).toHaveValue(
      "4,000,001",
    );
    expect(
      await screen.findByText(/over your wallet limit/, {}, T),
    ).toBeVisible();
    await userEvent.click(
      screen.getByRole("button", { name: "Create top-up" }),
    );
    expect(screen.getByTestId("location")).toHaveTextContent(
      "/wallet/top-up?amount=04000001",
    );
  });
  it.each(["0", "-10", "1.5", "1,000", "1%0A"])(
    "ignores invalid checkout prefill %s",
    async (value) => {
      await openSignedIn(`/wallet/top-up?amount=${value}`);
      expect(await screen.findByLabelText("Amount (VND)", {}, T)).toHaveValue(
        "",
      );
    },
  );
  it("shows the server's top-up problem when the cached limit differs", async () => {
    const detail = "This is over your wallet limit. You can add up to 5 ₫.";
    server.use(
      http.post("*/api/wallets/me/top-ups", () =>
        HttpResponse.json({ detail }, { status: 422 }),
      ),
    );
    await openSignedIn("/wallet/top-up?amount=1000");
    await userEvent.click(
      await screen.findByRole("button", { name: "Create top-up" }, T),
    );
    expect(await screen.findByText(detail, {}, T)).toBeVisible();
    expect(screen.getByLabelText("Amount (VND)")).toHaveValue("1,000");
  });
  it("omits OTP guidance when the threshold equals the per-transaction limit", async () => {
    await openSend(1);
    expect(await screen.findByText("Before you send", {}, T)).toBeVisible();
    expect(
      await screen.findByText(/You can send up to/, {}, T),
    ).toHaveTextContent("2,000,000");
    expect(screen.queryByText(/^Amounts over/)).not.toBeInTheDocument();
  });
  it("shows OTP guidance when the threshold is below the per-transaction limit", async () => {
    await openSend(2);
    expect(
      await screen.findByText(/You can send up to/, {}, T),
    ).toHaveTextContent("50,000,000");
    expect(await screen.findByText(/^Amounts over/, {}, T)).toHaveTextContent(
      "2,000,000",
    );
  });
  it("my QR explains how to use the code", async () => {
    await openSignedIn("/wallet/qr");
    expect(await screen.findByText("How to use your QR", {}, T)).toBeVisible();
    expect(
      await screen.findByText(/QR payload: PAYMENT:/, {}, T),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Copy payment link" }),
    ).toBeVisible();
  });
  it("retries the delivered-orders lookup and shows empty only after success", async () => {
    let fail = true;
    const requests: URLSearchParams[] = [];
    server.use(
      http.get("*/api/me/orders", ({ request }) => {
        requests.push(new URL(request.url).searchParams);
        return fail
          ? new HttpResponse(null, { status: 503 })
          : HttpResponse.json({
              content: [],
              page: 0,
              size: 50,
              totalElements: 0,
            });
      }),
    );
    await openSignedIn("/me/returns/new");
    const orders = await screen.findByRole(
      "region",
      { name: "Orders you can return" },
      T,
    );
    expect(
      await within(orders).findByText("Could not load your orders.", {}, T),
    ).toBeVisible();
    expect(
      within(orders).queryByText(/No delivered orders/),
    ).not.toBeInTheDocument();
    expect(
      within(orders).getByRole("link", { name: "See all orders" }),
    ).toHaveAttribute("href", "/me/orders");
    fail = false;
    await userEvent.click(
      within(orders).getByRole("button", { name: "Retry" }),
    );
    expect(
      await within(orders).findByText(/No delivered orders/, {}, T),
    ).toBeVisible();
    expect(requests.at(-1)?.get("size")).toBe("50");
    expect(requests.at(-1)?.get("status")).toBe("DELIVERED");
  });
  it("retries picker failures and clears a picked top-up when it expires", async () => {
    let listCalls = 0;
    let detailCalls = 0;
    server.use(
      http.get("*/api/wallets/me/transactions", async () => {
        await delay(150);
        if (++listCalls === 1) return new HttpResponse(null, { status: 503 });
        return HttpResponse.json({
          content: [{ id: "task-076", type: "TOP_UP", status: "PENDING" }],
        });
      }),
      http.get("*/api/top-ups/task-076", () => {
        if (++detailCalls === 1) return new HttpResponse(null, { status: 503 });
        return HttpResponse.json({
          id: "task-076",
          reference: "TOP-TASK076",
          status: "PENDING",
          amount: "25000",
          expiresAt: new Date(Date.now() + 2000).toISOString(),
        });
      }),
    );
    await openSignedIn("/bank-sim/transfer");
    const user = userEvent.setup();
    expect(
      await screen.findByText("Loading pending top-ups…", {}, T),
    ).toBeVisible();
    expect(
      await screen.findByText("Could not load pending top-ups.", {}, T),
    ).toBeVisible();
    expect(
      screen.queryByText(/Pick a pending top-up above/),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(detailCalls).toBe(1), T);
    await user.click(await screen.findByRole("button", { name: "Retry" }, T));

    const pick = await screen.findByRole("button", { name: /TOP-TASK076/ }, T);
    expect(screen.getByText(/Pick a pending top-up above/)).toBeVisible();
    await user.click(pick);
    const reference = screen.getByRole("textbox", { name: "Top-up reference" });
    expect(reference).toHaveValue("TOP-TASK076");
    expect(screen.getByLabelText("Amount (VND)")).toHaveValue("25,000");
    expect(await screen.findByText("Expired", {}, T)).toBeVisible();
    expect(pick).toBeDisabled();
    expect(reference).toHaveValue("");
    expect(screen.getByLabelText("Amount (VND)")).toHaveValue("");
    expect(
      screen.queryByText(/Pick a pending top-up above/),
    ).not.toBeInTheDocument();
  }, 15000);
  it("leaves reference entry available without querying wallets for a seller", async () => {
    let listCalls = 0;
    server.use(
      http.get("*/api/wallets/me/transactions", () => {
        listCalls++;
        return new HttpResponse(null, { status: 401 });
      }),
    );
    await openSignedIn("/bank-sim/transfer", "0910000001");
    expect(
      await screen.findByText(
        "Paste the reference from the top-up screen.",
        {},
        T,
      ),
    ).toBeVisible();
    expect(listCalls).toBe(0);
    expect(
      screen.queryByText(
        /Choose a pending top-up above|Loading pending top-ups/,
      ),
    ).not.toBeInTheDocument();
  });
  it("profile has the account card; verify has the tier comparison", async () => {
    await openSignedIn("/me/profile");
    expect(await screen.findByText("Your account", {}, T)).toBeVisible();
    expect(screen.getByText(/Wallet tier/)).toBeVisible();
  });
  it("verify compares the tiers and shows monthly usage", async () => {
    await openSignedIn("/me/verify");
    expect(await screen.findByText("Verification tiers", {}, T)).toBeVisible();
    expect(await screen.findByText(/used this month/, {}, T)).toBeVisible();
    expect(screen.getByRole("meter")).toBeInTheDocument();
  });
  it("addresses show the checkout tip once there is an address", async () => {
    const login = await fetch(
      new URL("/api/auth/login", window.location.origin),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ login: "0900000001", password: "demo123" }),
      },
    );
    setSession((await login.json()) as Tokens);
    await request("/me/addresses", {
      method: "POST",
      body: JSON.stringify({
        recipient: "An",
        phone: "0900000001",
        address: "1 Le Loi, Ben Nghe, District 1, HCM",
        isDefault: true,
      }),
    });
    render(
      <MemoryRouter initialEntries={["/me/addresses"]}>
        <App />
      </MemoryRouter>,
    );
    expect(
      await screen.findByText(/pre-selected at checkout/, {}, T),
    ).toBeVisible();
  });
  it("the login page lists trust lines for shoppers", async () => {
    render(
      <MemoryRouter initialEntries={["/login"]}>
        <App />
      </MemoryRouter>,
    );
    expect(
      await screen.findByText("Codes sent to your phone", {}, T),
    ).toBeVisible();
  });
});
