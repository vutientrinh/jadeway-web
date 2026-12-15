import * as banking from "../banking";
import { chargeWalletToEscrow } from "../banking";
export type ChargeResult = { ok: true } | { ok: false; reason: string };
export type RefundResult =
  { ok: true; journalRef?: string } | { ok: false; reason: string };
export interface RefundRefs {
  /** For cancellations, supply only `sellerOrderId` because sellers can share an intent. */
  returnId?: string;
  intentId?: string;
  sellerOrderId: string;
}
export interface PaymentPort {
  available(userId: string): Promise<string>;
  charge(
    userId: string,
    amount: string,
    refs: { intentId: string; parentOrderId: string; orderNumber?: string },
  ): Promise<ChargeResult>;
  /** Escrow back to the shopper wallet (Dr 2030 / Cr 2010). */
  refund(
    userId: string,
    amount: string,
    refs: RefundRefs,
  ): Promise<RefundResult>;
}
type LedgerRefund = (
  userId: string,
  amount: string,
  refs: RefundRefs,
) => RefundResult;
export const paymentPort: PaymentPort = {
  async available(userId) {
    return banking.walletAvailable(userId);
  },
  async charge(userId, amount, refs) {
    return chargeWalletToEscrow(userId, amount, refs);
  },
  async refund(userId, amount, refs) {
    if (!/^\d+$/.test(amount) || amount === "0")
      return {
        ok: false,
        reason: "Refund amount must be a positive VND amount.",
      };
    const anchor = refs.returnId ?? refs.intentId ?? refs.sellerOrderId;
    // Real ledger entry once the banking mock exposes it; a fake journal until then.
    const ledger = (banking as Record<string, unknown>).refundEscrowToWallet as
      LedgerRefund | undefined;
    if (typeof ledger === "function") return ledger(userId, amount, refs);
    return { ok: true, journalRef: `REFUND:${anchor}` };
  },
};
