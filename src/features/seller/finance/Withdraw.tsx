import Big from "big.js";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { MoneyText, StatusBadge } from "@/components/shared";
import { OtpChallenge } from "../../banking/OtpChallenge";
import { request } from "../../banking/client";
import { MoneyInput } from "../MoneyInput";
import { ErrorText } from "../common";
import { OTP_VALID_MS, type Finance, type Payout } from "./types";
import { refreshBalances } from "./api";

export function Withdraw({
  finance: f,
  close,
}: {
  finance: Finance;
  close: () => void;
}) {
  const client = useQueryClient();
  const [amount, setAmount] = useState("");
  const [review, setReview] = useState(false);
  const [payout, setPayout] = useState<Payout>();
  const [code, setCode] = useState("");
  const [key, setKey] = useState(() => crypto.randomUUID());
  const verifying = payout?.status === "REQUIRES_OTP";
  const done = payout && !verifying;
  const send = useMutation({
    meta: { suppressSuccessToast: true },
    mutationFn: () =>
      request<Payout>(
        verifying
          ? "/seller/payouts/" + payout.id + "/confirm"
          : "/seller/payouts",
        {
          method: "POST",
          headers: { "Idempotency-Key": key },
          body: JSON.stringify(
            verifying ? { otpId: payout.otpId, code } : { amount },
          ),
        },
      ),
    onSuccess: (p) => {
      setPayout(p);
      setKey(crypto.randomUUID());
      refreshBalances(client);
    },
  });
  function edit() {
    if (payout) setKey(crypto.randomUUID());
    setPayout(undefined);
    setReview(false);
    setCode("");
    send.reset();
  }
  const error = !amount
    ? ""
    : new Big(amount).lt(f.minPayout) || new Big(amount).gt(f.maxPayout)
      ? "Enter an amount within the payout limits."
      : new Big(amount).gt(f.available)
        ? "Amount exceeds available balance."
        : "";
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !send.isPending) close();
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogTitle className="text-h3 font-semibold">
          {done
            ? "Withdrawal submitted"
            : verifying
              ? "Verify withdrawal"
              : review
                ? "Review withdrawal"
                : "Withdraw funds"}
        </DialogTitle>
        <DialogDescription className="my-3 text-sm text-muted-foreground">
          {f.bankAccount?.accountHolder}
          <br />
          {f.bankAccount?.bankName} {f.bankAccount?.accountNumberMasked}
        </DialogDescription>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (send.isPending) return;
            if (done) close();
            else if (!review) {
              if (amount && !error) setReview(true);
            } else send.mutate();
          }}
        >
          {!review ? (
            <>
              <Field label="Withdrawal amount" error={error}>
                <MoneyInput
                  required
                  value={amount}
                  onValueChange={(v) => {
                    setAmount(v);
                    setKey(crypto.randomUUID());
                  }}
                />
              </Field>
              <div className="text-sm">
                Limits <MoneyText amount={f.minPayout} size="small" /> to{" "}
                <MoneyText amount={f.maxPayout} size="small" />
              </div>
              <div className="flex justify-between">
                Available <MoneyText amount={f.available} />
              </div>
            </>
          ) : (
            <div className="flex justify-between">
              Withdrawal <MoneyText amount={amount} />
            </div>
          )}
          <div className="flex justify-between">
            Fee <MoneyText amount={f.payoutFee} />
          </div>
          {verifying && payout.otpId ? (
            <OtpChallenge
              challenge={{
                otpId: payout.otpId,
                resendAvailableAt: "",
                expiresAt: new Date(
                  Date.parse(payout.requestedAt) + OTP_VALID_MS,
                ).toISOString(),
              }}
              code={code}
              onCodeChange={(v) => {
                setCode(v);
                send.reset();
                setKey(crypto.randomUUID());
              }}
              onChange={() => {}}
              onExpired={edit}
            />
          ) : done ? (
            <div role="status" className="space-y-2">
              <StatusBadge status={payout.status} />{" "}
              <span className="font-mono text-sm">{payout.reference}</span>
              <p>Track the bank decision in Payouts.</p>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Withdrawals above{" "}
              <MoneyText amount={f.otpThreshold} size="small" /> require a
              verification code.
            </p>
          )}
          <ErrorText error={send.error} />
          <div className="flex flex-wrap justify-end gap-2">
            {!done && (
              <Button
                type="button"
                variant="secondary"
                disabled={send.isPending}
                onClick={review ? edit : close}
              >
                {review ? "Edit amount" : "Cancel"}
              </Button>
            )}
            <Button
              type="submit"
              disabled={send.isPending || (!review && (!amount || !!error))}
            >
              {send.isPending
                ? "Submitting…"
                : done
                  ? "Done"
                  : verifying
                    ? "Verify and withdraw"
                    : review
                      ? "Confirm withdrawal"
                      : "Review"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
