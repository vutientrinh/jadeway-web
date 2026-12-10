import Big from "big.js";
import { http, HttpResponse } from "msw";
import type {
  AdminNote,
  FinancePaymentDetail,
  FinancePaymentRow,
  FinanceRefundRow,
  FinanceSummary,
  PaymentsByDay,
  PaymentsByDayRow,
  StaffNotification,
  SupportSummary,
} from "../../features/backoffice/types";
import type {
  PaymentIntent,
  SellerOrderStatus,
} from "../../features/commerce/types";
import { getDB } from "../commerce/db";
import {
  customerOf as returnCustomer,
  OPEN_STATUSES,
} from "../commerce/returns";
import {
  adminState,
  banking,
  saveAdminState,
} from "../admin-marketplace/state";
import {
  audit,
  body,
  customerOf,
  page,
  problem,
  slaBreached,
  staff,
  sum,
  type StaffUser,
  type StoredOrder,
} from "../admin-marketplace";

const API = new URL("/api", location.origin).href;
const path = (value: string) => `${API}${value}`;
const DAY = 24 * 3600 * 1000;
const now = () => new Date().toISOString();
const ESCROW: SellerOrderStatus[] = [
  "PAID",
  "CONFIRMED",
  "PACKED",
  "SHIPPED",
  "DELIVERED",
];
const NOTE_ROLES = ["ADMIN", "SUPPORT"];
const FINANCE_ROLES = ["ADMIN", "FINANCE"];
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const NOTE_MAX = 1000;

/** Staff sign-in plus one of `roles`; `any` accepts every staff role. */
function guard(request: Request, roles: string[] | "any") {
  const user = staff(request);
  if (!user) return { error: problem(401, "Staff sign-in required") };
  if (roles !== "any" && !user.roles.some((r) => roles.includes(r)))
    return { error: problem(403, "Your role cannot do this") };
  return { user };
}

const orders = () => getDB().orders as StoredOrder[];
const day = (iso: string) => iso.slice(0, 10);
const inRange = (iso: string, from?: string | null, to?: string | null) =>
  (!from || day(iso) >= from) && (!to || day(iso) <= to);

// ---------- payments (derived from payment intents) ----------

function intentOrders(intent: PaymentIntent) {
  return orders().filter(
    (o) =>
      (o.paymentIntentId ?? o.payment.intentId) === intent.id ||
      o.parentOrderId === intent.parentOrderId,
  );
}

function paymentRow(intent: PaymentIntent): FinancePaymentRow {
  const mine = intentOrders(intent).sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );
  const first = mine[0];
  return {
    id: intent.id,
    orderNumber: intent.orderNumber,
    customer: first ? customerOf(first) : { name: "Unknown", phone: "" },
    method: intent.method,
    status: intent.status,
    amount: intent.amount,
    ...(intent.failureReason ? { failureReason: intent.failureReason } : {}),
    createdAt:
      first?.createdAt ??
      new Date(Date.parse(intent.expiresAt) - 15 * 60000).toISOString(),
    expiresAt: intent.expiresAt,
  };
}

const PAYMENT_PROBLEMS = ["FAILED", "EXPIRED"];
const PAYMENT_STATUS_FILTERS = [
  ...PAYMENT_PROBLEMS,
  "CANCELLED",
  "PROBLEM",
] as const;

function paymentDetail(intent: PaymentIntent): FinancePaymentDetail {
  const row = paymentRow(intent);
  const mine = intentOrders(intent);
  const events: FinancePaymentDetail["events"] = [
    {
      type: "PaymentIntentCreated",
      at: row.createdAt,
      summary: `${intent.method === "WALLET" ? "Wallet" : "VietQR"} intent for ${intent.amount} VND`,
    },
  ];
  if (["FAILED", "EXPIRED", "CANCELLED"].includes(intent.status)) {
    const cancelled = mine
      .flatMap((o) => o.timeline)
      .find((t) => t.status === "CANCELLED");
    events.push({
      type: `Payment${intent.status.charAt(0)}${intent.status.slice(1).toLowerCase()}`,
      at: cancelled?.at ?? intent.expiresAt,
      summary: intent.failureReason ?? `Intent ${intent.status.toLowerCase()}`,
    });
  }
  for (const order of mine)
    for (const step of order.timeline)
      if (step.status !== "PENDING_PAYMENT")
        events.push({
          type: `Order${step.status.charAt(0)}${step.status.slice(1).toLowerCase()}`,
          at: step.at,
          summary: `${order.orderNumber}: ${step.note ?? step.status}`,
        });
  events.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  return {
    ...row,
    ...(intent.reference ? { reference: intent.reference } : {}),
    orders: mine.map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      seller: o.seller.name,
      status: o.status,
      total: o.total,
    })),
    events,
  };
}

// ---------- refunds (derived from returns) ----------

function refundedAt(r: { timeline: { status: string; at: string }[] }) {
  return [...r.timeline].reverse().find((t) => t.status === "REFUNDED")?.at;
}

function customerOfReturn(
  r: { id: string; orderId: string } & Parameters<typeof returnCustomer>[0],
) {
  const order = orders().find((o) => o.id === r.orderId);
  return order
    ? customerOf(order)
    : { name: returnCustomer(r).name, phone: "" };
}

function refundRows(): FinanceRefundRow[] {
  return (getDB().returns ?? [])
    .filter((r) => r.refund)
    .map((r) => {
      const done = r.refund!.status === "SUCCEEDED";
      const at = refundedAt(r);
      return {
        id: r.id,
        returnNumber: r.returnNumber,
        orderId: r.orderId,
        orderNumber: r.orderNumber,
        customer: customerOfReturn(r),
        seller: { id: r.seller.id, name: r.seller.name },
        amount: r.refund!.amount,
        refundTo: r.refundTo,
        status: done ? ("REFUNDED" as const) : ("PENDING" as const),
        requestedAt: r.createdAt,
        ...(done && at ? { refundedAt: at } : {}),
        ...(r.refund!.journalRef ? { journalRef: r.refund!.journalRef } : {}),
      };
    })
    .sort(
      (a, b) =>
        Date.parse(b.refundedAt ?? b.requestedAt) -
        Date.parse(a.refundedAt ?? a.requestedAt),
    );
}

// ---------- summaries ----------

function supportSummary(): SupportSummary {
  const returns = getDB().returns ?? [];
  return {
    openReturns: returns.filter((r) => OPEN_STATUSES.includes(r.status)).length,
    disputedReturns: returns.filter((r) => r.status === "DISPUTED").length,
    stuckOrders: orders().filter(slaBreached).length,
  };
}

function financeSummary(): FinanceSummary {
  const since = Date.now() - 30 * DAY;
  const intents = getDB().intents.map(paymentRow);
  const recent = intents.filter((i) => Date.parse(i.createdAt) >= since);
  const pending = refundRows().filter((r) => r.status === "PENDING");
  return {
    paymentVolume30d: sum(
      recent.filter((i) => i.status === "SUCCEEDED").map((i) => i.amount),
    ),
    succeeded30d: recent.filter((i) => i.status === "SUCCEEDED").length,
    failedOrExpired30d: recent.filter((i) =>
      PAYMENT_PROBLEMS.includes(i.status),
    ).length,
    escrowHeld: sum(
      orders()
        .filter((o) => ESCROW.includes(o.status))
        .map((o) => o.total),
    ),
    refundsPending: {
      count: pending.length,
      amount: sum(pending.map((r) => r.amount)),
    },
  };
}

function paymentsByDay(
  from: string,
  to: string,
  method: string | null,
): PaymentsByDay {
  const blank = () => ({
    intents: 0,
    succeeded: 0,
    failed: 0,
    expired: 0,
    cancelled: 0,
    volume: new Big(0),
    refunded: new Big(0),
  });
  const days = new Map<string, ReturnType<typeof blank>>();
  const bucket = (date: string) => {
    let b = days.get(date);
    if (!b) days.set(date, (b = blank()));
    return b;
  };
  for (const intent of getDB().intents.map(paymentRow)) {
    if (method && intent.method !== method) continue;
    if (!inRange(intent.createdAt, from, to)) continue;
    const b = bucket(day(intent.createdAt));
    b.intents += 1;
    if (intent.status === "SUCCEEDED") {
      b.succeeded += 1;
      b.volume = b.volume.plus(intent.amount);
    } else if (intent.status === "FAILED") b.failed += 1;
    else if (intent.status === "EXPIRED") b.expired += 1;
    else if (intent.status === "CANCELLED") b.cancelled += 1;
  }
  for (const refund of refundRows())
    if (refund.refundedAt && inRange(refund.refundedAt, from, to)) {
      const b = bucket(day(refund.refundedAt));
      b.refunded = b.refunded.plus(refund.amount);
    }
  const rows: PaymentsByDayRow[] = [...days.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, b]) => ({
      date,
      intents: b.intents,
      succeeded: b.succeeded,
      failed: b.failed,
      expired: b.expired,
      cancelled: b.cancelled,
      volume: b.volume.toFixed(0),
      refunded: b.refunded.toFixed(0),
    }));
  const total = (
    key: "intents" | "succeeded" | "failed" | "expired" | "cancelled",
  ) => rows.reduce((n, r) => n + r[key], 0);
  return {
    from,
    to,
    rows,
    totals: {
      intents: total("intents"),
      succeeded: total("succeeded"),
      failed: total("failed"),
      expired: total("expired"),
      cancelled: total("cancelled"),
      volume: sum(rows.map((r) => r.volume)),
      refunded: sum(rows.map((r) => r.refunded)),
    },
  };
}

// ---------- notifications ----------

function staffNotifications(user: StaffUser): StaffNotification[] {
  const read = adminState().staffNotificationReadAt[user.id] ?? {};
  const roles = user.roles;
  const admin = roles.includes("ADMIN");
  const support = admin || roles.includes("SUPPORT");
  const finance = admin || roles.includes("FINANCE");
  const db = getDB();
  const items: Omit<StaffNotification, "readAt">[] = [];
  if (admin) {
    for (const product of db.products)
      if (product.status === "PENDING_REVIEW")
        items.push({
          id: `moderation-${product.id}`,
          kind: "MODERATION",
          title: "Product waiting for review",
          body: `${product.name} from ${product.seller.name} needs a decision.`,
          href: "/admin/marketplace/moderation",
          createdAt:
            (product as { reviewAt?: string }).reviewAt ??
            new Date(0).toISOString(),
        });
    for (const seller of db.sellers)
      if (db.onboarding[seller.id]?.status === "UNDER_REVIEW")
        items.push({
          id: `seller-${seller.id}-review`,
          kind: "SELLER",
          title: "Seller application under review",
          body: `${seller.name} submitted its shop for approval.`,
          href: `/admin/marketplace/sellers/${seller.id}`,
          createdAt: new Date(0).toISOString(),
        });
  }
  if (support) {
    for (const r of db.returns ?? [])
      if (r.status === "DISPUTED" || (r.status === "REQUESTED" && !admin))
        items.push({
          id: `return-${r.id}-${r.status.toLowerCase()}`,
          kind: "RETURN",
          title:
            r.status === "DISPUTED"
              ? "Return in dispute"
              : "New return request",
          body: `${r.returnNumber} for order ${r.orderNumber} (${r.seller.name}).`,
          href: `/admin/marketplace/returns/${r.id}`,
          createdAt: r.dispute?.openedAt ?? r.createdAt,
        });
    for (const order of orders().filter(slaBreached))
      items.push({
        id: `stuck-${order.id}`,
        kind: "ORDER",
        title: "Order not shipped in time",
        body: `${order.orderNumber} has been paid for over 24 hours (${order.seller.name}).`,
        href: `/admin/marketplace/orders/${order.id}`,
        createdAt: order.payment.paidAt ?? order.createdAt,
      });
  }
  if (finance) {
    for (const refund of refundRows().filter((r) => r.status === "PENDING"))
      items.push({
        id: `refund-${refund.id}-pending`,
        kind: "PAYMENT",
        title: "Refund pending",
        body: `${refund.returnNumber}: ${refund.amount} VND to ${refund.customer.name}.`,
        href: `/admin/finance/refunds/${refund.id}`,
        createdAt: refund.requestedAt,
      });
    const since = Date.now() - 7 * DAY;
    for (const payment of db.intents.map(paymentRow))
      if (payment.status === "FAILED" && Date.parse(payment.createdAt) >= since)
        items.push({
          id: `payment-${payment.id}-failed`,
          kind: "PAYMENT",
          title: "Payment failed",
          body: `${payment.orderNumber}: ${payment.failureReason ?? "the payment did not go through"}.`,
          href: `/admin/finance/payments/${payment.id}`,
          createdAt: payment.createdAt,
        });
  }
  return items
    .map((item) => ({ ...item, readAt: read[item.id] ?? null }))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

// ---------- notes ----------

function noteSubject(type: string, id: string) {
  if (type === "CUSTOMER")
    return banking().users.some(
      (u) => u.id === id && u.roles.includes("SHOPPER"),
    );
  if (type === "ORDER") return orders().some((o) => o.id === id);
  return false;
}

// ---------- handlers ----------

function paged<T>(rows: T[], url: URL) {
  return HttpResponse.json(page(rows, url));
}

export const backofficeHandlers = [
  http.get(path("/admin/notes"), ({ request }) => {
    const g = guard(request, NOTE_ROLES);
    if (g.error) return g.error;
    const p = new URL(request.url).searchParams;
    const type = p.get("subjectType") ?? "";
    const id = p.get("subjectId") ?? "";
    if (!["CUSTOMER", "ORDER"].includes(type) || !id)
      return problem(
        400,
        "Give subjectType (CUSTOMER or ORDER) and subjectId.",
      );
    if (!noteSubject(type, id)) return problem(404, "Subject not found");
    return HttpResponse.json(
      adminState()
        .notes.filter((n) => n.subjectType === type && n.subjectId === id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    );
  }),
  http.post(path("/admin/notes"), async ({ request }) => {
    const g = guard(request, NOTE_ROLES);
    if (g.error) return g.error;
    const input = await body<AdminNote>(request);
    const type = String(input.subjectType ?? "");
    const subjectId = String(input.subjectId ?? "");
    if (!["CUSTOMER", "ORDER"].includes(type) || !subjectId)
      return problem(
        400,
        "Give subjectType (CUSTOMER or ORDER) and subjectId.",
      );
    if (!noteSubject(type, subjectId)) return problem(404, "Subject not found");
    const text = String(input.text ?? "").trim();
    if (!text || text.length > NOTE_MAX)
      return problem(
        422,
        text
          ? `Keep the note under ${NOTE_MAX} characters.`
          : "Write a note first.",
        [
          {
            field: "text",
            message: text
              ? `Use at most ${NOTE_MAX} characters.`
              : "Write a note first.",
          },
        ],
      );
    const note: AdminNote = {
      id: crypto.randomUUID(),
      subjectType: type as AdminNote["subjectType"],
      subjectId,
      text,
      author: {
        name: g.user!.fullName,
        role: g.user!.roles.includes("ADMIN") ? "ADMIN" : "SUPPORT",
      },
      createdAt: now(),
    };
    adminState().notes.push(note);
    saveAdminState();
    audit(g.user!, "note.add", `${type.toLowerCase()}:${subjectId}`, null, {
      noteId: note.id,
    });
    return HttpResponse.json(note, { status: 201 });
  }),

  http.get(path("/admin/support/summary"), ({ request }) => {
    const g = guard(request, NOTE_ROLES);
    if (g.error) return g.error;
    return HttpResponse.json(supportSummary());
  }),
  http.get(path("/admin/finance/summary"), ({ request }) => {
    const g = guard(request, FINANCE_ROLES);
    if (g.error) return g.error;
    return HttpResponse.json(financeSummary());
  }),

  http.get(path("/admin/finance/refunds"), ({ request }) => {
    const g = guard(request, FINANCE_ROLES);
    if (g.error) return g.error;
    const url = new URL(request.url);
    const p = url.searchParams;
    const status = p.get("status");
    const from = p.get("from");
    const to = p.get("to");
    if (status && !["PENDING", "REFUNDED"].includes(status))
      return problem(400, "status must be PENDING or REFUNDED.");
    if (
      (from && !ISO_DAY.test(from)) ||
      (to && !ISO_DAY.test(to)) ||
      (from && to && from > to)
    )
      return problem(400, "Check the date range.");
    const q = p.get("q")?.toLowerCase().trim();
    let rows = refundRows();
    if (status) rows = rows.filter((r) => r.status === status);
    rows = rows.filter((r) => inRange(r.refundedAt ?? r.requestedAt, from, to));
    if (q)
      rows = rows.filter(
        (r) =>
          r.returnNumber.toLowerCase().includes(q) ||
          r.orderNumber.toLowerCase().includes(q) ||
          r.customer.name.toLowerCase().includes(q) ||
          r.customer.phone.includes(q),
      );
    return paged(rows, url);
  }),

  http.get(path("/admin/finance/payments"), ({ request }) => {
    const g = guard(request, FINANCE_ROLES);
    if (g.error) return g.error;
    const url = new URL(request.url);
    const p = url.searchParams;
    const status = p.get("status") ?? "PROBLEM";
    const method = p.get("method");
    const from = p.get("from");
    const to = p.get("to");
    if (!(PAYMENT_STATUS_FILTERS as readonly string[]).includes(status))
      return problem(
        400,
        "status must be FAILED, EXPIRED, CANCELLED or PROBLEM.",
      );
    if (method && !["WALLET", "VIETQR"].includes(method))
      return problem(400, "method must be WALLET or VIETQR.");
    if (
      (from && !ISO_DAY.test(from)) ||
      (to && !ISO_DAY.test(to)) ||
      (from && to && from > to)
    )
      return problem(400, "Check the date range.");
    const q = p.get("q")?.toLowerCase().trim();
    const wanted = status === "PROBLEM" ? PAYMENT_PROBLEMS : [status];
    let rows = getDB()
      .intents.map(paymentRow)
      .filter((r) => wanted.includes(r.status))
      .filter((r) => !method || r.method === method)
      .filter((r) => inRange(r.createdAt, from, to));
    if (q)
      rows = rows.filter(
        (r) =>
          r.orderNumber.toLowerCase().includes(q) ||
          r.customer.name.toLowerCase().includes(q) ||
          r.customer.phone.includes(q),
      );
    rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return paged(rows, url);
  }),
  http.get(path("/admin/finance/payments/:id"), ({ request, params }) => {
    const g = guard(request, FINANCE_ROLES);
    if (g.error) return g.error;
    const intent = getDB().intents.find((i) => i.id === params.id);
    return intent
      ? HttpResponse.json(paymentDetail(intent))
      : problem(404, "Payment not found");
  }),

  http.get(path("/admin/finance/reports/payments-by-day"), ({ request }) => {
    const g = guard(request, FINANCE_ROLES);
    if (g.error) return g.error;
    const p = new URL(request.url).searchParams;
    const to = p.get("to") ?? day(now());
    const from =
      p.get("from") ?? day(new Date(Date.parse(to) - 29 * DAY).toISOString());
    const method = p.get("method");
    if (
      !ISO_DAY.test(from) ||
      !ISO_DAY.test(to) ||
      Number.isNaN(Date.parse(from)) ||
      Number.isNaN(Date.parse(to))
    )
      return problem(400, "Use dates like 2026-12-31.");
    if (from > to) return problem(400, "The start date is after the end date.");
    if ((Date.parse(to) - Date.parse(from)) / DAY > 92)
      return problem(400, "Pick a range of at most 92 days.");
    if (method && !["WALLET", "VIETQR"].includes(method))
      return problem(400, "method must be WALLET or VIETQR.");
    return HttpResponse.json(paymentsByDay(from, to, method));
  }),

  http.get(path("/admin/notifications"), ({ request }) => {
    const g = guard(request, "any");
    if (g.error) return g.error;
    return paged(staffNotifications(g.user!), new URL(request.url));
  }),
  http.get(path("/admin/notifications/unread-count"), ({ request }) => {
    const g = guard(request, "any");
    if (g.error) return g.error;
    return HttpResponse.json({
      count: staffNotifications(g.user!).filter((n) => !n.readAt).length,
    });
  }),
  http.post(path("/admin/notifications/read"), async ({ request }) => {
    const g = guard(request, "any");
    if (g.error) return g.error;
    const input = await body<{ ids: string[]; all: boolean }>(request);
    if (!input.all && !Array.isArray(input.ids))
      return problem(400, "Send { ids: string[] } or { all: true }.");
    const state = adminState();
    const mine = (state.staffNotificationReadAt[g.user!.id] ??= {});
    const available = staffNotifications(g.user!);
    const ids = input.all
      ? available.map((n) => n.id)
      : available.filter((n) => input.ids!.includes(n.id)).map((n) => n.id);
    for (const id of ids) mine[id] ??= now();
    saveAdminState();
    return new HttpResponse(null, { status: 204 });
  }),
];
