import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { PageHeader, MoneyText, StatusBadge } from "@/components/shared";
import type { PageResponse } from "../commerce/types";
import { History } from "../seller/finance/History";
import type { BankPayout } from "../seller/finance/types";
import { refreshBalances } from "../seller/finance/api";
import { request } from "./client";
export default function BankPayouts() {
  const client = useQueryClient();
  const [params] = useSearchParams(),
    page = params.get("page") ?? "0";
  const [decision, setDecision] = useState<{
    row: BankPayout;
    action: "accept" | "reject";
  }>();
  const [reason, setReason] = useState("");
  const q = useQuery({
    queryKey: ["bank-sim", "payouts", page],
    queryFn: () =>
      request<PageResponse<BankPayout>>(
        "/bank-sim/payouts?page=" + encodeURIComponent(page),
      ),
    refetchInterval: 10000,
  });
  const answer = useMutation({
    mutationFn: ({ row, action }: NonNullable<typeof decision>) =>
      request<BankPayout>("/bank-sim/payouts/" + row.id + "/" + action, {
        method: "POST",
        body: action === "reject" ? JSON.stringify({ reason }) : undefined,
      }),
    onSuccess: () => setDecision(undefined),
    onSettled: () => refreshBalances(client),
  });
  const reject = decision?.action === "reject";
  return (
    <div className="space-y-4">
      <PageHeader
        title="Seller payouts"
        description="Review withdrawals sent to the bank."
      />
      <History
        query={q}
        pageKey="page"
        empty="No payouts yet. Submit a withdrawal in Seller Center."
      >
        {(row) => (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1 text-sm">
              <strong>{row.sellerName}</strong>
              <p>
                {row.bankName} {row.accountNumberMasked}
              </p>
              <p className="text-muted-foreground">
                <span className="font-mono">{row.reference}</span> ·{" "}
                {new Date(row.requestedAt).toLocaleString()}
              </p>
            </div>
            <div className="grid justify-items-end gap-1">
              <MoneyText amount={row.amount} />
              <StatusBadge status={row.status} />
            </div>
            {row.status === "PROCESSING" && (
              <div className="flex gap-2">
                {(["reject", "accept"] as const).map((action) => (
                  <Button
                    key={action}
                    variant={action === "reject" ? "secondary" : "soft"}
                    onClick={() => {
                      answer.reset();
                      setReason("");
                      setDecision({ row, action });
                    }}
                  >
                    {action === "reject" ? "Reject" : "Accept"}
                  </Button>
                ))}
              </div>
            )}
          </div>
        )}
      </History>
      {decision && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !answer.isPending) setDecision(undefined);
          }}
        >
          <DialogContent>
            <DialogTitle className="font-semibold">
              {reject ? "Reject" : "Accept"} {decision.row.reference}?
            </DialogTitle>
            <DialogDescription className="my-4">
              {reject ? "Return funds to" : "Complete the bank transfer for"}{" "}
              {decision.row.sellerName} ·{" "}
              <MoneyText amount={decision.row.amount} />
            </DialogDescription>
            {reject && (
              <Field label="Rejection reason">
                <Input
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </Field>
            )}
            {answer.error && <p role="alert">{answer.error.message}</p>}
            <div className="mt-4 flex justify-end gap-2">
              <Button
                variant="secondary"
                disabled={answer.isPending}
                onClick={() => setDecision(undefined)}
              >
                Cancel
              </Button>
              <Button
                variant={reject ? "destructive" : "primary"}
                disabled={answer.isPending || (reject && !reason.trim())}
                onClick={() => answer.mutate(decision)}
              >
                {reject ? "Reject payout" : "Accept payout"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
