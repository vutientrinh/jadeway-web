import type {
  Money,
  PaymentIntentStatus,
  PaymentMethod,
  ReturnRefundTo,
} from "../commerce/types";

export type { PageResponse } from "../commerce/types";

export interface AdminNote {
  id: string;
  subjectType: "CUSTOMER" | "ORDER";
  subjectId: string;
  text: string;
  author: { name: string; role: "ADMIN" | "SUPPORT" };
  createdAt: string;
}

export interface SupportSummary {
  openReturns: number;
  disputedReturns: number;
  stuckOrders: number;
}

export interface FinanceSummary {
  paymentVolume30d: Money;
  succeeded30d: number;
  failedOrExpired30d: number;
  escrowHeld: Money;
  refundsPending: { count: number; amount: Money };
}

export interface FinanceRefundRow {
  id: string;
  returnNumber: string;
  orderId: string;
  orderNumber: string;
  customer: { name: string; phone: string };
  seller: { id: string; name: string };
  amount: Money;
  refundTo: ReturnRefundTo;
  status: "PENDING" | "REFUNDED";
  requestedAt: string;
  refundedAt?: string;
  journalRef?: string;
}

export interface FinancePaymentRow {
  id: string;
  orderNumber: string;
  customer: { name: string; phone: string };
  method: PaymentMethod;
  status: PaymentIntentStatus;
  amount: Money;
  failureReason?: string;
  createdAt: string;
  expiresAt: string;
}

export interface FinancePaymentDetail extends FinancePaymentRow {
  reference?: string;
  orders: {
    id: string;
    orderNumber: string;
    seller: string;
    status: string;
    total: Money;
  }[];
  events: { type: string; at: string; summary: string }[];
}

export interface PaymentsByDayRow {
  date: string;
  intents: number;
  succeeded: number;
  failed: number;
  expired: number;
  cancelled: number;
  volume: Money;
  refunded: Money;
}

export interface PaymentsByDay {
  from: string;
  to: string;
  rows: PaymentsByDayRow[];
  totals: Omit<PaymentsByDayRow, "date">;
}

export type StaffNotificationKind =
  "MODERATION" | "RETURN" | "ORDER" | "PAYMENT" | "SELLER";

export interface StaffNotification {
  id: string;
  kind: StaffNotificationKind;
  title: string;
  body: string;
  href: string;
  createdAt: string;
  readAt: string | null;
}
