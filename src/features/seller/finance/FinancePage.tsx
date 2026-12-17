import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Download } from "lucide-react";
import {
  PageHeader,
  MoneyText,
  StatusBadge,
  ErrorState,
} from "@/components/shared";
import { TableSkeleton } from "@/components/TableSkeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { request } from "../../banking/client";
import type { PageResponse } from "../../commerce/types";
import type { Payout } from "./types";
import { exportSettlements, settlements, useFinance } from "./api";
import { History } from "./History";
import { ErrorText } from "../common";
import { Withdraw } from "./Withdraw";

function Settlements() {
  const [params, set] = useSearchParams();
  const from = params.get("from") ?? "",
    to = params.get("to") ?? "",
    page = Number(params.get("page")) || 0;
  const invalid = !!to && from > to;
  const query = useQuery({
    queryKey: ["commerce", "seller", "settlements", from, to, page],
    queryFn: () => settlements(from, to, page),
    enabled: !invalid,
  });
  const csv = useMutation({
    meta: { suppressSuccessToast: true },
    mutationFn: () => exportSettlements(from, to),
  });
  function filter(name: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    next.delete("page");
    set(next);
  }
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-h3 font-semibold">Settlements</h2>
        <Button
          variant="secondary"
          disabled={invalid || !query.data?.totalElements || csv.isPending}
          onClick={() => csv.mutate()}
        >
          <Download size={16} />
          {csv.isPending ? "Exporting…" : "Export CSV"}
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:flex">
        {["from", "to"].map((k) => (
          <Field key={k} label={k === "from" ? "From" : "To"}>
            <Input
              type="date"
              className="min-w-0"
              value={k === "from" ? from : to}
              onChange={(e) => filter(k, e.target.value)}
            />
          </Field>
        ))}
      </div>
      <ErrorText error={csv.error} />
      {invalid ? (
        <p role="alert">The end date must be on or after the start date.</p>
      ) : (
        <History
          query={query}
          pageKey="page"
          empty={
            from || to
              ? "No settlements in this period. Try other dates."
              : "Completed orders appear here after escrow is released."
          }
        >
          {(s) => (
            <Link
              className="flex items-center justify-between gap-2 hover:underline"
              to={"/seller/finance/settlements/" + s.id}
            >
              <span className="grid gap-1">
                <span className="font-mono text-sm text-primary">
                  {s.orderNumber}
                </span>
                <span className="text-sm text-muted-foreground">
                  {new Date(s.settledAt).toLocaleDateString()}
                </span>
              </span>
              <MoneyText amount={s.net} tone="success" sign="plus" />
            </Link>
          )}
        </History>
      )}
    </section>
  );
}
function Payouts() {
  const [params] = useSearchParams();
  const page = params.get("payoutPage") ?? "0";
  const query = useQuery({
    queryKey: ["commerce", "seller", "payouts", page],
    queryFn: () =>
      request<PageResponse<Payout>>(
        "/seller/payouts?size=10&page=" + encodeURIComponent(page),
      ),
    refetchOnWindowFocus: "always",
    refetchInterval: (q) =>
      q.state.data?.content.some((p) =>
        ["PROCESSING", "REQUIRES_OTP"].includes(p.status),
      )
        ? 5000
        : false,
  });
  return (
    <section className="space-y-3">
      <h2 className="text-h3 font-semibold">Payouts</h2>
      <History
        query={query}
        pageKey="payoutPage"
        empty="Your withdrawals will appear here."
      >
        {(p) => (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1 text-sm">
              <div className="font-mono">{p.reference}</div>
              <div className="text-muted-foreground">
                {new Date(p.requestedAt).toLocaleString()}
              </div>
              <div>
                {p.bankName} {p.accountNumberMasked}
              </div>
              {p.failureReason && (
                <p className="break-words text-destructive">
                  {p.failureReason}
                </p>
              )}
            </div>
            <div className="grid justify-items-end gap-2">
              <MoneyText amount={p.amount} />
              <StatusBadge status={p.status} />
            </div>
          </div>
        )}
      </History>
    </section>
  );
}
export function FinancePage() {
  const q = useFinance(),
    f = q.data;
  const [open, setOpen] = useState(false);
  return (
    <>
      <PageHeader
        title="Finance"
        actions={
          <Button disabled={!f?.bankAccount} onClick={() => setOpen(true)}>
            Withdraw
          </Button>
        }
      />
      {q.isError ? (
        <ErrorState retry={() => void q.refetch()} />
      ) : !f ? (
        <TableSkeleton columns={3} label="Loading balances" />
      ) : (
        <div className="space-y-8">
          <section className="rounded-lg border border-border bg-card p-5">
            <dl className="grid items-center gap-5 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr]">
              <div className="sm:col-span-2 lg:col-span-1">
                <dt className="mb-1 text-sm text-muted-foreground">
                  Available to withdraw
                </dt>
                <dd>
                  <MoneyText amount={f.available} size="display" />
                </dd>
              </div>
              {[
                ["Pending escrow", f.pendingEscrow],
                ["In transit", f.inTransit],
              ].map(([name, value]) => (
                <div
                  key={name}
                  className="flex items-center justify-between gap-2 sm:block"
                >
                  <dt className="text-sm text-muted-foreground">{name}</dt>
                  <dd>
                    <MoneyText amount={value} />
                  </dd>
                </div>
              ))}
            </dl>
            {!f.bankAccount && (
              <p>A verified bank account is required to withdraw.</p>
            )}
            <div className="mt-5 border-t border-border pt-4">
              <h2 className="font-semibold">Expected releases</h2>
              <p className="text-sm text-muted-foreground">
                Only delivered orders have a release date.
              </p>
              {f.upcoming.length ? (
                f.upcoming.map((r) => (
                  <div
                    key={r.releaseDate}
                    className="mt-3 flex flex-wrap justify-between gap-2 text-sm"
                  >
                    <span>
                      {r.releaseDate} · {r.orderCount}{" "}
                      {r.orderCount === 1 ? "order" : "orders"}
                    </span>
                    <MoneyText amount={r.net} size="small" />
                  </div>
                ))
              ) : (
                <p className="mt-2 text-sm">No scheduled releases.</p>
              )}
            </div>
          </section>
          <Settlements />
          <Payouts />
          {open && <Withdraw finance={f} close={() => setOpen(false)} />}
        </div>
      )}
    </>
  );
}
