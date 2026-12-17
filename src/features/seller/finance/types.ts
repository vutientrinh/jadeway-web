export interface BankAccount {
  bankName: string;
  accountNumberMasked: string;
  accountHolder: string;
}
export interface Finance {
  available: string;
  pendingEscrow: string;
  inTransit: string;
  minPayout: string;
  maxPayout: string;
  payoutFee: string;
  otpThreshold: string;
  bankAccount: BankAccount | null;
  upcoming: { releaseDate: string; orderCount: number; net: string }[];
}
export interface Settlement {
  id: string;
  sellerOrderId: string;
  orderNumber: string;
  settledAt: string;
  gross: string;
  shipping: string;
  commission: string;
  vat: string;
  refunded: string;
  net: string;
}
export interface SettlementDetail extends Settlement {
  commissionRatePercent: string;
  vatRatePercent: string;
  journalRef: string;
  deliveredAt: string;
  releasedAt: string;
}
export interface Payout {
  id: string;
  reference: string;
  amount: string;
  fee: string;
  status: "REQUIRES_OTP" | "PROCESSING" | "COMPLETED" | "REJECTED" | "EXPIRED";
  bankName: string;
  accountNumberMasked: string;
  requestedAt: string;
  completedAt?: string;
  failureReason?: string;
  otpId?: string;
  otpRequired: boolean;
}
export type BankPayout = Pick<
  Payout,
  | "id"
  | "reference"
  | "amount"
  | "bankName"
  | "accountNumberMasked"
  | "status"
  | "requestedAt"
> & { sellerName: string };
export const OTP_VALID_MS = 300000;
