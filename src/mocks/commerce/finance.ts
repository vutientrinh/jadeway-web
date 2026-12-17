import Big from "big.js";
import { http, HttpResponse } from "msw";
import {
  OTP_VALID_MS,
  type Finance,
  type Payout,
  type SettlementDetail,
  type BankPayout,
} from "../../features/seller/finance/types";
import { getDB, saveDB } from "./db";
import { deliveredAt, RETURN_WINDOW_DAYS, type StoredOrder } from "./returns";

export interface StoredPayout {
  sellerId: string;
  payout: Payout;
  attempts: number;
}
const now = () => new Date().toISOString();
const uid = () => crypto.randomUUID();
const limits = {
  minPayout: "50000",
  maxPayout: "50000000",
  otpThreshold: "2000000",
  payoutFee: "0",
};
function lines(order: StoredOrder, refunded: string) {
  const { gross, commission, vatOnCommission: vat } = order.money;
  const shipping = order.shippingFee;
  return {
    gross,
    commission,
    vat,
    shipping,
    refunded,
    net: new Big(gross)
      .plus(shipping)
      .minus(refunded)
      .minus(commission)
      .minus(vat)
      .toFixed(0),
  };
}
function refunds() {
  const sums = new Map<string, Big>();
  for (const r of getDB().returns) {
    if (r.status === "REFUNDED")
      sums.set(
        r.orderId,
        (sums.get(r.orderId) ?? new Big("0")).plus(r.refundAmount),
      );
  }
  return sums;
}
export function release(
  order: StoredOrder,
  refunded = refunds().get(order.id)?.toFixed(0) ?? "0",
) {
  const records = (getDB().settlements ??= {});
  if (order.status !== "COMPLETED" || records[order.id]) return;
  const settledAt =
    order.timeline.find((t) => t.status === "COMPLETED")?.at ?? now();
  const id = uid();
  records[order.id] = {
    id,
    sellerOrderId: order.id,
    orderNumber: order.orderNumber,
    settledAt,
    ...lines(order, refunded),
    commissionRatePercent: "5",
    vatRatePercent: "10",
    journalRef: "JR-" + id,
    deliveredAt:
      order.timeline.find((t) => t.status === "DELIVERED")?.at ?? settledAt,
    releasedAt: settledAt,
  };
  order.money.escrowStatus = "RELEASED";
}
function payouts() {
  const rows = (getDB().payouts ??= []);
  let changed = false;
  for (const { payout: p } of rows) {
    if (
      p.status === "REQUIRES_OTP" &&
      Date.parse(p.requestedAt) + OTP_VALID_MS <= Date.now()
    ) {
      p.status = "EXPIRED";
      changed = true;
    }
  }
  if (changed) saveDB();
  return rows;
}
export function ledger(seller: string) {
  const db = getDB();
  const settlements: SettlementDetail[] = [];
  const upcoming = new Map<string, Finance["upcoming"][number]>();
  const refunded = refunds();
  let available = new Big("0"),
    pending = new Big("0"),
    transit = new Big("0");
  let changed = false;
  for (const order of db.orders) {
    if (order.seller.id !== seller) continue;
    const amount = refunded.get(order.id)?.toFixed(0) ?? "0";
    if (order.status === "COMPLETED") {
      // Backfill pre-finance local storage and historical orders.
      if (!db.settlements?.[order.id]) {
        release(order, amount);
        changed = true;
      }
      const row = db.settlements![order.id];
      settlements.push(row);
      available = available.plus(row.net);
    } else if (
      order.payment.status === "SUCCEEDED" &&
      !["CANCELLED", "REFUNDED", "PENDING_PAYMENT"].includes(order.status) &&
      order.money.escrowStatus === "PENDING"
    ) {
      const { net } = lines(order, amount);
      pending = pending.plus(net);
      const delivered = deliveredAt(order);
      if (delivered !== undefined) {
        const releaseDate = new Date(delivered + RETURN_WINDOW_DAYS * 86400000)
          .toISOString()
          .slice(0, 10);
        const group = upcoming.get(releaseDate) ?? {
          releaseDate,
          orderCount: 0,
          net: "0",
        };
        group.orderCount++;
        group.net = new Big(group.net).plus(net).toFixed(0);
        upcoming.set(releaseDate, group);
      }
    }
  }
  if (changed) saveDB();
  for (const { sellerId, payout: p } of payouts()) {
    if (sellerId !== seller) continue;
    if (p.status === "PROCESSING" || p.status === "COMPLETED")
      available = available.minus(p.amount);
    if (p.status === "PROCESSING") transit = transit.plus(p.amount);
  }
  const bank = db.onboarding[seller]?.steps.bank;
  const finance: Finance = {
    ...limits,
    available: available.toFixed(0),
    pendingEscrow: pending.toFixed(0),
    inTransit: transit.toFixed(0),
    upcoming: [...upcoming.values()].sort((a, b) =>
      a.releaseDate.localeCompare(b.releaseDate),
    ),
    bankAccount: bank
      ? {
          bankName: bank.bankName,
          accountHolder: bank.accountHolder,
          accountNumberMasked: "•••• " + bank.accountNumber.slice(-4),
        }
      : null,
  };
  return { finance, settlements };
}
function bankView({ sellerId, payout }: StoredPayout): BankPayout {
  const {
    id,
    reference,
    amount,
    bankName,
    accountNumberMasked,
    status,
    requestedAt,
  } = payout;
  return {
    id,
    reference,
    amount,
    bankName,
    accountNumberMasked,
    status,
    requestedAt,
    sellerName: getDB().settings[sellerId].shopName,
  };
}

interface Helpers {
  path: (value: string) => string;
  sellerId: (request: Request) => string | undefined;
  bad: (status: number, message: string) => Response;
  page: <T>(
    items: T[],
    url: URL,
  ) => {
    content: T[];
    page: number;
    size: number;
    totalElements: number;
    totalPages: number;
  };
}
export function financeHandlers({ path, sellerId, bad, page }: Helpers) {
  const mine = (request: Request) => ledger(sellerId(request)!);
  const payoutResponse = (p: Payout, status: number) =>
    HttpResponse.json(p, {
      status,
      headers:
        p.status === "REQUIRES_OTP" ? { "X-Mock-OTP": "123456" } : undefined,
    });
  async function submit(request: Request, id?: string) {
    const token = request.headers.get("Idempotency-Key");
    if (!token) return bad(400, "Idempotency-Key is required");
    const body = (await request.json().catch(() => null)) as {
      amount?: string;
      otpId?: string;
      code?: string;
    } | null;
    if (!body || typeof body !== "object")
      return bad(422, "Invalid payout request");
    const seller = sellerId(request)!;
    const key = JSON.stringify(["payout", seller, id, token]);
    // Store only a fingerprint for the mock verification attempt.
    const fingerprint = Array.from(
      new Uint8Array(
        await crypto.subtle.digest(
          "SHA-256",
          new TextEncoder().encode(
            JSON.stringify(body, Object.keys(body).sort()),
          ),
        ),
      ),
    ).join(".");
    const db = getDB(),
      previous = db.keys[key],
      status = id ? 200 : 201;
    if (previous)
      return previous.body === fingerprint
        ? payoutResponse(previous.result as Payout, status)
        : bad(409, "Request key already used with other details");
    const { finance } = mine(request);
    let payout: Payout;
    if (id) {
      const row = payouts().find(
        (r) => r.sellerId === seller && r.payout.id === id,
      );
      if (!row) return bad(404, "Payout not found");
      payout = row.payout;
      if (payout.status !== "REQUIRES_OTP")
        return bad(422, "Verification ended. Check the payout status.");
      if (body.otpId !== payout.otpId || body.code !== "123456") {
        if (++row.attempts >= 5) payout.status = "EXPIRED";
        saveDB();
        return bad(
          422,
          row.attempts >= 5
            ? "Too many attempts. Start again."
            : "Incorrect verification code",
        );
      }
      if (new Big(payout.amount).gt(finance.available))
        return bad(422, "Amount exceeds available balance");
      payout.status = "PROCESSING";
      delete payout.otpId;
    } else {
      const { bankAccount: bank } = finance;
      if (!bank) return bad(422, "A verified payout account is required");
      const amount = body.amount;
      if (
        typeof amount !== "string" ||
        !/^\d{1,19}$/.test(amount) ||
        new Big(amount).lt(limits.minPayout) ||
        new Big(amount).gt(limits.maxPayout)
      )
        return bad(422, "Amount outside payout limits");
      if (new Big(amount).gt(finance.available))
        return bad(422, "Amount exceeds available balance");
      const otpRequired = new Big(amount).gt(limits.otpThreshold);
      payout = {
        id: uid(),
        reference: "PO-" + uid().slice(0, 12).toUpperCase(),
        requestedAt: now(),
        amount,
        fee: limits.payoutFee,
        bankName: bank.bankName,
        accountNumberMasked: bank.accountNumberMasked,
        otpRequired,
        status: otpRequired ? "REQUIRES_OTP" : "PROCESSING",
        ...(otpRequired ? { otpId: uid() } : {}),
      };
      payouts().unshift({ sellerId: seller, payout, attempts: 0 });
    }
    db.keys[key] = { body: fingerprint, result: { ...payout } };
    saveDB();
    return payoutResponse(payout, status);
  }
  return [
    http.get(path("/seller/finance"), ({ request }) =>
      HttpResponse.json(mine(request).finance),
    ),
    http.get(path("/seller/finance/settlements"), ({ request }) => {
      const u = new URL(request.url),
        from = u.searchParams.get("from"),
        to = u.searchParams.get("to");
      const list = mine(request)
        .settlements.filter((s) => {
          const date = s.settledAt.slice(0, 10);
          return (!from || date >= from) && (!to || date <= to);
        })
        .sort((a, b) => b.settledAt.localeCompare(a.settledAt))
        .map(
          ({
            id,
            sellerOrderId,
            orderNumber,
            settledAt,
            gross,
            shipping,
            commission,
            vat,
            refunded,
            net,
          }) => ({
            id,
            sellerOrderId,
            orderNumber,
            settledAt,
            gross,
            shipping,
            commission,
            vat,
            refunded,
            net,
          }),
        );
      return HttpResponse.json(page(list, u));
    }),
    http.get(path("/seller/finance/settlements/:id"), ({ request, params }) => {
      const row = mine(request).settlements.find((s) => s.id === params.id);
      return row ? HttpResponse.json(row) : bad(404, "Settlement not found");
    }),
    http.get(path("/seller/payouts"), ({ request }) => {
      const u = new URL(request.url),
        status = u.searchParams.get("status"),
        seller = sellerId(request);
      return HttpResponse.json(
        page(
          payouts()
            .filter(
              (r) =>
                r.sellerId === seller &&
                (!status || r.payout.status === status),
            )
            .map((r) => r.payout),
          u,
        ),
      );
    }),
    http.post(path("/seller/payouts"), ({ request }) => submit(request)),
    http.post(path("/seller/payouts/:id/confirm"), ({ request, params }) =>
      submit(request, String(params.id)),
    ),
    http.get(path("/bank-sim/payouts"), ({ request }) => {
      const u = new URL(request.url),
        status = u.searchParams.get("status");
      return HttpResponse.json(
        page(
          payouts()
            .filter(
              ({ payout: p }) =>
                ["PROCESSING", "COMPLETED", "REJECTED"].includes(p.status) &&
                (!status || status === p.status),
            )
            .map(bankView),
          u,
        ),
      );
    }),
    http.post(
      path("/bank-sim/payouts/:id/:action"),
      async ({ request, params }) => {
        const reject = params.action === "reject";
        if (!reject && params.action !== "accept")
          return bad(404, "Unknown decision");
        const body = reject
          ? ((await request.json().catch(() => null)) as {
              reason?: string;
            } | null)
          : null;
        const row = payouts().find((r) => r.payout.id === params.id);
        if (!row) return bad(404, "Payout not found");
        const p = row.payout;
        if (p.status !== "PROCESSING")
          return bad(409, "Payout is not awaiting a bank decision");
        if (reject) {
          if (typeof body?.reason !== "string" || !body.reason.trim())
            return bad(422, "Enter a rejection reason");
          p.failureReason = body.reason.trim();
        }
        p.status = reject ? "REJECTED" : "COMPLETED";
        p.completedAt = now();
        saveDB();
        return HttpResponse.json(bankView(row));
      },
    ),
  ];
}
