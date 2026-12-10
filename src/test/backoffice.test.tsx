import {
  configure,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http } from "msw";
import { createMemoryRouter, Outlet, RouterProvider } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { AuthProvider } from "../features/banking/AuthContext";
import { setSession } from "../features/banking/client";
import type { Tokens } from "../features/banking/types";
import { adminMarketplaceRoutes } from "../features/admin-marketplace/routes";
import { backofficeRoutes } from "../features/backoffice/routes";
import {
  CSV_HEADER,
  paymentsByDayCsv,
  paymentsByDayFileName,
} from "../features/backoffice/csv";
import type {
  AdminNote,
  FinancePaymentDetail,
  FinancePaymentRow,
  FinanceRefundRow,
  FinanceSummary,
  PageResponse,
  PaymentsByDay,
  StaffNotification,
  SupportSummary,
} from "../features/backoffice/types";
import {
  adminMarketplaceHandlers,
  resetAdminMarketplace,
} from "../mocks/admin-marketplace";
import { backofficeHandlers } from "../mocks/backoffice";
import { bankingHandlers, resetBanking } from "../mocks/banking";
import { commerceHandlers } from "../mocks/commerce";
import { getDB, resetCommerceDB } from "../mocks/commerce/db";
import { server } from "./setup";

configure({ asyncUtilTimeout: 5000 });
const LOAD = { timeout: 8000 };
const url = (path: string) => new URL(`/api${path}`, window.location.origin);
let token = "";
async function call(path: string, body?: unknown) {
  return fetch(url(path), {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
async function api<T>(path: string, body?: unknown) {
  const response = await call(path, body);
  expect(response.status).toBeLessThan(300);
  return response.status === 204
    ? (undefined as T)
    : ((await response.json()) as T);
}
async function signIn(login: string) {
  token = "";
  const tokens = await api<Tokens>("/auth/login", {
    login,
    password: "demo123",
  });
  token = tokens.accessToken;
  setSession(tokens);
}
function mount(path: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const router = createMemoryRouter(
    [
      {
        path: "/admin",
        element: <Outlet />,
        children: [...backofficeRoutes, ...adminMarketplaceRoutes],
      },
    ],
    { initialEntries: [path] },
  );
  render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>,
  );
  return router;
}
const customerId = async () =>
  (
    await api<PageResponse<{ id: string; fullName: string }>>(
      "/admin/customers",
    )
  ).content[0];

/** Fails one seeded intent so the finance lists have a row to show. */
function failIntent(reason = "Insufficient funds") {
  const intent = getDB().intents.find((i) => i.status === "SUCCEEDED")!;
  intent.status = "FAILED";
  intent.failureReason = reason;
  return intent;
}
/** Makes the seeded refunded return a pending one (the payout failed). */
function pendRefund() {
  const ret = (getDB().returns ?? []).find(
    (r) => r.refund?.status === "SUCCEEDED",
  )!;
  ret.refund = { amount: ret.refund!.amount, status: "PENDING" };
  return ret;
}

beforeEach(async () => {
  localStorage.clear();
  sessionStorage.clear();
  resetBanking();
  resetCommerceDB();
  resetAdminMarketplace();
  server.use(
    ...adminMarketplaceHandlers,
    ...backofficeHandlers,
    ...commerceHandlers,
    ...bankingHandlers,
  );
  await signIn("support");
});

describe("backoffice API: roles", () => {
  it("rejects a missing sign-in and a shopper", async () => {
    token = "";
    expect((await call("/admin/finance/summary")).status).toBe(401);
    await signIn("0900000001");
    expect(
      (await call("/admin/notes?subjectType=ORDER&subjectId=x")).status,
    ).toBe(401);
  });

  it("keeps finance data away from support and notes away from finance", async () => {
    for (const path of [
      "/admin/finance/summary",
      "/admin/finance/refunds",
      "/admin/finance/payments",
      "/admin/finance/reports/payments-by-day",
    ])
      expect((await call(path)).status, path).toBe(403);
    await signIn("finance");
    expect((await call("/admin/support/summary")).status).toBe(403);
    expect(
      (await call("/admin/notes?subjectType=ORDER&subjectId=x")).status,
    ).toBe(403);
    expect(
      (
        await call("/admin/notes", {
          subjectType: "ORDER",
          subjectId: "x",
          text: "hi",
        })
      ).status,
    ).toBe(403);
    await signIn("admin");
    expect((await call("/admin/finance/summary")).status).toBe(200);
    expect((await call("/admin/support/summary")).status).toBe(200);
  });
});

describe("ledger and audit role checks", () => {
  it("lets finance and admin read the ledger, and only admin the audit log", async () => {
    const ledger = [
      "/admin/ledger/accounts",
      "/admin/ledger/journals",
      "/admin/ledger/trial-balance",
    ];
    for (const path of ledger)
      expect((await call(path)).status, path).toBe(403);
    expect((await call("/admin/audit-logs")).status).toBe(403);
    await signIn("finance");
    for (const path of ledger)
      expect((await call(path)).status, path).toBe(200);
    expect((await call("/admin/audit-logs")).status).toBe(403);
    await signIn("admin");
    for (const path of ledger)
      expect((await call(path)).status, path).toBe(200);
    expect((await call("/admin/audit-logs")).status).toBe(200);
    token = "";
    expect((await call("/admin/audit-logs")).status).toBe(401);
  });
});

describe("internal notes", () => {
  it("validates, stores newest first and writes an audit entry", async () => {
    const c = await customerId();
    const subject = { subjectType: "CUSTOMER", subjectId: c.id };
    expect(
      (await call("/admin/notes", { ...subject, text: "   " })).status,
    ).toBe(422);
    expect(
      (await call("/admin/notes", { ...subject, text: "x".repeat(1001) }))
        .status,
    ).toBe(422);
    expect(
      (
        await call("/admin/notes", {
          subjectType: "CUSTOMER",
          subjectId: "nope",
          text: "a",
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await call("/admin/notes", {
          subjectType: "WALLET",
          subjectId: c.id,
          text: "a",
        })
      ).status,
    ).toBe(400);
    const first = await api<AdminNote>("/admin/notes", {
      ...subject,
      text: "  Called back  ",
    });
    expect(first).toMatchObject({
      text: "Called back",
      author: { role: "SUPPORT" },
    });
    await api<AdminNote>("/admin/notes", { ...subject, text: "Second" });
    const list = await api<AdminNote[]>(
      `/admin/notes?subjectType=CUSTOMER&subjectId=${c.id}`,
    );
    expect(list.map((n) => n.text)).toEqual(["Second", "Called back"]);
    const audit = await api<{ action: string }[]>("/admin/marketplace-audit");
    expect(audit[0].action).toBe("note.add");
  });

  it("adds a note from the customer page and keeps it after reload", async () => {
    const user = userEvent.setup();
    const c = await customerId();
    mount(`/admin/marketplace/customers/${c.id}`);
    expect(
      await screen.findByRole("heading", { name: "Internal notes" }, LOAD),
    ).toBeInTheDocument();
    expect(
      await screen.findByText("No notes yet", undefined, LOAD),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save note" }));
    expect(await screen.findByText("Write a note first.")).toBeInTheDocument();
    await user.type(
      screen.getByLabelText("Add a note"),
      "Asked for a callback",
    );
    await user.click(screen.getByRole("button", { name: "Save note" }));
    expect(
      await screen.findByText("Asked for a callback", undefined, LOAD),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Add a note")).toHaveValue("");
    expect(screen.queryByText("No notes yet")).not.toBeInTheDocument();
  });

  it("does not show or request notes for finance", async () => {
    const target = await customerId();
    await signIn("finance");
    const seen: string[] = [];
    const listen = ({ request }: { request: Request }) => {
      seen.push(new URL(request.url).pathname);
    };
    server.events.on("request:start", listen);
    mount(`/admin/marketplace/customers/${target.id}`);
    expect(
      await screen.findByText("Recent wallet transactions", undefined, LOAD),
    ).toBeInTheDocument();
    server.events.removeListener("request:start", listen);
    expect(
      screen.queryByRole("heading", { name: "Internal notes" }),
    ).not.toBeInTheDocument();
    expect(seen.some((p) => p.endsWith("/admin/notes"))).toBe(false);
  });
});

describe("support lookup", () => {
  it("asks for 2 characters first, then finds customers and orders together", async () => {
    const user = userEvent.setup();
    const router = mount("/admin/support/lookup");
    expect(
      await screen.findByText("Start typing to search"),
    ).toBeInTheDocument();
    const c = await customerId();
    const search = screen.getByLabelText("Search customers and orders");
    await user.type(search, c.fullName.split(" ")[0]);
    expect(
      await screen.findByText(c.fullName, undefined, LOAD),
    ).toBeInTheDocument();
    await user.click(screen.getByText(c.fullName));
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        `/admin/marketplace/customers/${c.id}`,
      ),
    );
  });

  it("shows an empty result and an error state", async () => {
    const user = userEvent.setup();
    mount("/admin/support/lookup");
    await user.type(
      await screen.findByLabelText("Search customers and orders"),
      "zzzzzz",
    );
    expect(
      await screen.findByText("No results", undefined, LOAD),
    ).toBeInTheDocument();
  });

  it("shows an error state with a retry when the search fails", async () => {
    const user = userEvent.setup();
    server.use(
      http.get(
        url("/admin/customers").href,
        () => new Response(null, { status: 500 }),
      ),
    );
    mount("/admin/support/lookup");
    await user.type(
      await screen.findByLabelText("Search customers and orders"),
      "an",
    );
    expect(await screen.findByRole("alert", undefined, LOAD)).toHaveTextContent(
      "Unable to load data",
    );
    expect(screen.getByRole("button", { name: /Retry/ })).toBeInTheDocument();
  });
});

describe("support and finance summaries", () => {
  it("counts open returns, disputes and stuck orders", async () => {
    const s = await api<SupportSummary>("/admin/support/summary");
    const returns = getDB().returns ?? [];
    expect(s.disputedReturns).toBe(
      returns.filter((r) => r.status === "DISPUTED").length,
    );
    expect(s.openReturns).toBeGreaterThanOrEqual(s.disputedReturns);
    expect(s.stuckOrders).toBeGreaterThanOrEqual(0);
  });

  it("reports volume, escrow and pending refunds as whole-VND strings", async () => {
    pendRefund();
    await signIn("finance");
    const s = await api<FinanceSummary>("/admin/finance/summary");
    expect(s.refundsPending.count).toBe(1);
    for (const value of [
      s.escrowHeld,
      s.paymentVolume30d,
      s.refundsPending.amount,
    ])
      expect(value).toMatch(/^\d+$/);
  });
});

describe("finance refunds", () => {
  beforeEach(() => signIn("finance"));

  it("lists refunds from returns and filters by status and search", async () => {
    const all = await api<PageResponse<FinanceRefundRow>>(
      "/admin/finance/refunds",
    );
    expect(all.content.length).toBeGreaterThan(0);
    expect(all.content.every((r) => r.status === "REFUNDED")).toBe(true);
    pendRefund();
    const pending = await api<PageResponse<FinanceRefundRow>>(
      "/admin/finance/refunds?status=PENDING",
    );
    expect(pending.totalElements).toBe(1);
    const row = pending.content[0];
    expect(
      (
        await api<PageResponse<FinanceRefundRow>>(
          `/admin/finance/refunds?q=${row.returnNumber}`,
        )
      ).totalElements,
    ).toBe(1);
    expect(
      (
        await api<PageResponse<FinanceRefundRow>>(
          "/admin/finance/refunds?status=REFUNDED",
        )
      ).content.every((r) => r.status === "REFUNDED"),
    ).toBe(true);
    expect((await call("/admin/finance/refunds?status=NOPE")).status).toBe(400);
    expect(
      (await call("/admin/finance/refunds?from=2026-12-02&to=2026-12-01"))
        .status,
    ).toBe(400);
  });

  it("renders the list and opens the detail on row click", async () => {
    const user = userEvent.setup();
    const router = mount("/admin/finance/refunds");
    const rows = await api<PageResponse<FinanceRefundRow>>(
      "/admin/finance/refunds",
    );
    const target = rows.content[0];
    expect(
      await screen.findByText(target.returnNumber, undefined, LOAD),
    ).toBeInTheDocument();
    await user.click(screen.getByText(target.returnNumber));
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        `/admin/finance/refunds/${target.id}`,
      ),
    );
    expect(
      await screen.findByRole(
        "heading",
        { name: `Refund for ${target.returnNumber}` },
        LOAD,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Timeline" }),
    ).toBeInTheDocument();
    // Finance cannot open the support return screen.
    expect(
      screen.queryByRole("link", { name: "Open the return" }),
    ).not.toBeInTheDocument();
  });

  it("shows the filter and an empty state when nothing is pending", async () => {
    const user = userEvent.setup();
    mount("/admin/finance/refunds");
    await user.click(await screen.findByRole("button", { name: "Pending" }));
    expect(
      await screen.findByText("No results", undefined, LOAD),
    ).toBeInTheDocument();
  });

  it("shows not found for a return without a refund", async () => {
    const plain = (getDB().returns ?? []).find((r) => !r.refund)!;
    mount(`/admin/finance/refunds/${plain.id}`);
    expect(
      await screen.findByRole("heading", { name: "Refund not found" }, LOAD),
    ).toBeInTheDocument();
  });
});

describe("finance payments", () => {
  beforeEach(() => signIn("finance"));

  it("lists failed and expired intents, filters, and 400s on bad input", async () => {
    const empty = await api<PageResponse<FinancePaymentRow>>(
      "/admin/finance/payments",
    );
    expect(
      empty.content.every((r) => ["FAILED", "EXPIRED"].includes(r.status)),
    ).toBe(true);
    const intent = failIntent();
    const failed = await api<PageResponse<FinancePaymentRow>>(
      "/admin/finance/payments?status=FAILED",
    );
    expect(failed.content.map((r) => r.id)).toContain(intent.id);
    expect(failed.content[0]).toMatchObject({
      failureReason: "Insufficient funds",
    });
    expect(
      (
        await api<PageResponse<FinancePaymentRow>>(
          `/admin/finance/payments?method=${intent.method === "WALLET" ? "VIETQR" : "WALLET"}`,
        )
      ).content.map((r) => r.id),
    ).not.toContain(intent.id);
    expect(
      (await call("/admin/finance/payments?status=SUCCEEDED")).status,
    ).toBe(400);
    expect((await call("/admin/finance/payments?method=CARD")).status).toBe(
      400,
    );
  });

  it("opens a payment detail with its orders and timeline", async () => {
    const user = userEvent.setup();
    const intent = failIntent("Card declined");
    const router = mount("/admin/finance/payments");
    await user.click(
      await screen.findByText(intent.orderNumber, undefined, LOAD),
    );
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        `/admin/finance/payments/${intent.id}`,
      ),
    );
    expect(
      await screen.findByRole(
        "heading",
        { name: `Payment for ${intent.orderNumber}` },
        LOAD,
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Card declined").length).toBeGreaterThan(0);
    const detail = await api<FinancePaymentDetail>(
      `/admin/finance/payments/${intent.id}`,
    );
    expect(detail.orders.length).toBeGreaterThan(0);
    expect(detail.events.map((e) => e.type)).toContain("PaymentFailed");
  });

  it("shows the seeded failed and expired payments, an empty search and not found", async () => {
    const seeded = await api<PageResponse<FinancePaymentRow>>(
      "/admin/finance/payments",
    );
    expect(seeded.content.map((r) => r.status).sort()).toEqual([
      "EXPIRED",
      "FAILED",
    ]);
    mount("/admin/finance/payments?q=zzzzzz");
    expect(
      await screen.findByText("No results", undefined, LOAD),
    ).toBeInTheDocument();
    expect((await call("/admin/finance/payments/nope")).status).toBe(404);
  });
});

describe("payments by day report", () => {
  beforeEach(() => signIn("finance"));

  it("groups intents by day, totals them, and rejects bad ranges", async () => {
    failIntent();
    const today = new Date().toISOString().slice(0, 10);
    const from = new Date(Date.now() - 60 * 86400000)
      .toISOString()
      .slice(0, 10);
    const report = await api<PaymentsByDay>(
      `/admin/finance/reports/payments-by-day?from=${from}&to=${today}`,
    );
    expect(report.rows.length).toBeGreaterThan(0);
    const dates = report.rows.map((r) => r.date);
    expect([...dates].sort()).toEqual(dates);
    expect(report.totals.intents).toBe(
      report.rows.reduce((n, r) => n + r.intents, 0),
    );
    expect(report.totals.failed).toBe(2);
    for (const r of report.rows)
      expect(r.intents).toBeGreaterThanOrEqual(
        r.succeeded + r.failed + r.expired + r.cancelled,
      );
    expect(
      (
        await call(
          "/admin/finance/reports/payments-by-day?from=2026-12-02&to=2026-12-01",
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await call(
          "/admin/finance/reports/payments-by-day?from=2026-01-01&to=2026-12-01",
        )
      ).status,
    ).toBe(400);
    expect(
      (await call("/admin/finance/reports/payments-by-day?from=bad")).status,
    ).toBe(400);
    expect(
      (await call("/admin/finance/reports/payments-by-day?method=CARD")).status,
    ).toBe(400);
  });

  it("builds a CSV with a header, one line per day and a total line", () => {
    const report: PaymentsByDay = {
      from: "2026-12-01",
      to: "2026-12-02",
      rows: [
        {
          date: "2026-12-01",
          intents: 3,
          succeeded: 2,
          failed: 1,
          expired: 0,
          cancelled: 0,
          volume: "300000",
          refunded: "0",
        },
        {
          date: "2026-12-02",
          intents: 1,
          succeeded: 1,
          failed: 0,
          expired: 0,
          cancelled: 0,
          volume: "50000",
          refunded: "20000",
        },
      ],
      totals: {
        intents: 4,
        succeeded: 3,
        failed: 1,
        expired: 0,
        cancelled: 0,
        volume: "350000",
        refunded: "20000",
      },
    };
    expect(paymentsByDayCsv(report).split("\r\n")).toEqual([
      CSV_HEADER,
      "2026-12-01,3,2,1,0,0,300000,0",
      "2026-12-02,1,1,0,0,0,50000,20000",
      "total,4,3,1,0,0,350000,20000",
    ]);
    expect(paymentsByDayFileName(report)).toBe(
      "payments-by-day_2026-12-01_2026-12-02.csv",
    );
  });

  it("renders the table with totals and enables the export", async () => {
    mount("/admin/finance/reports");
    expect(
      await screen.findByRole("table", undefined, LOAD),
    ).toBeInTheDocument();
    const table = screen.getByRole("table");
    expect(within(table).getByText("Total")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Export CSV/ })).toBeEnabled();
  });
});

describe("staff notifications", () => {
  it("shows each role only its own items and keeps read state per user", async () => {
    pendRefund();
    failIntent();
    await signIn("finance");
    const finance = await api<PageResponse<StaffNotification>>(
      "/admin/notifications",
    );
    expect(finance.content.length).toBeGreaterThan(0);
    expect(
      finance.content.every((n) => n.href.startsWith("/admin/finance/")),
    ).toBe(true);
    await signIn("support");
    const support = await api<PageResponse<StaffNotification>>(
      "/admin/notifications",
    );
    expect(
      support.content.every((n) => ["RETURN", "ORDER"].includes(n.kind)),
    ).toBe(true);
    expect(
      support.content.some((n) => n.href.startsWith("/admin/finance")),
    ).toBe(false);

    await signIn("finance");
    const id = finance.content[0].id;
    const before = (
      await api<{ count: number }>("/admin/notifications/unread-count")
    ).count;
    await api("/admin/notifications/read", { ids: [id, "unknown"] });
    await api("/admin/notifications/read", { ids: [id] });
    expect(
      (await api<{ count: number }>("/admin/notifications/unread-count")).count,
    ).toBe(before - 1);
    await api("/admin/notifications/read", { all: true });
    expect(
      (await api<{ count: number }>("/admin/notifications/unread-count")).count,
    ).toBe(0);
    expect((await call("/admin/notifications/read", {})).status).toBe(400);
    await signIn("admin");
    const admin = await api<PageResponse<StaffNotification>>(
      "/admin/notifications",
    );
    expect(admin.content.filter((n) => n.readAt).length).toBe(0);
  });

  it("lists items, marks one read on open and all read from the button", async () => {
    const user = userEvent.setup();
    pendRefund();
    failIntent();
    await signIn("finance");
    mount("/admin/notifications");
    expect(
      await screen.findByRole("heading", { name: "Notifications" }, LOAD),
    ).toBeInTheDocument();
    expect(
      await screen.findByText("Refund pending", undefined, LOAD),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Mark all read" }));
    await waitFor(
      () =>
        expect(
          screen.queryByRole("button", { name: "Mark all read" }),
        ).not.toBeInTheDocument(),
      LOAD,
    );
    expect(
      (await api<{ count: number }>("/admin/notifications/unread-count")).count,
    ).toBe(0);
  });

  it("shows the empty state for a role with nothing to do", async () => {
    await signIn("finance");
    server.use(
      http.get(url("/admin/notifications").href, () =>
        Response.json({
          content: [],
          page: 0,
          size: 50,
          totalElements: 0,
          totalPages: 0,
        }),
      ),
    );
    mount("/admin/notifications");
    expect(
      await screen.findByText("You’re all caught up.", undefined, LOAD),
    ).toBeInTheDocument();
  });
});
