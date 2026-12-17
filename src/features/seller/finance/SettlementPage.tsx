import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { MoneyText, PageHeader, ErrorState } from "@/components/shared";
import { TableSkeleton } from "@/components/TableSkeleton";
import { request } from "../../banking/client";
import type { SettlementDetail } from "./types";
export function SettlementPage() {
  const { id = "" } = useParams();
  const q = useQuery({
    queryKey: ["commerce", "seller", "settlement", id],
    queryFn: () =>
      request<SettlementDetail>(
        "/seller/finance/settlements/" + encodeURIComponent(id),
      ),
  });
  const s = q.data;
  return (
    <>
      <PageHeader
        title="Settlement detail"
        back={{ label: "Finance", to: "/seller/finance" }}
      />
      {q.isError ? (
        <ErrorState retry={() => void q.refetch()} />
      ) : !s ? (
        <TableSkeleton columns={2} label="Loading settlement" />
      ) : (
        <section className="space-y-4 rounded-lg border border-border bg-card p-5">
          <h2 className="font-semibold">
            <Link
              className="text-primary underline"
              to={"/seller/orders/" + s.sellerOrderId}
            >
              Order {s.orderNumber}
            </Link>
          </h2>
          <dl className="divide-y divide-border">
            {(
              [
                ["Gross items", s.gross, false],
                ["Shipping", s.shipping, false],
                ["Refunds", s.refunded, true],
                [
                  "Commission (" + s.commissionRatePercent + "%)",
                  s.commission,
                  true,
                ],
                ["VAT on commission (" + s.vatRatePercent + "%)", s.vat, true],
                ["Net released", s.net, false],
              ] as const
            ).map(([label, amount, deduct]) => (
              <div
                className="flex items-center justify-between gap-3 py-3 last:font-semibold"
                key={label}
              >
                <dt>{label}</dt>
                <dd>
                  <MoneyText
                    amount={amount}
                    sign={deduct && amount !== "0" ? "minus" : undefined}
                    tone={label === "Net released" ? "success" : "default"}
                  />
                </dd>
              </div>
            ))}
          </dl>
          <div className="space-y-2 text-sm text-muted-foreground">
            <p>Delivered {new Date(s.deliveredAt).toLocaleString()}</p>
            <p>Released {new Date(s.releasedAt).toLocaleString()}</p>
            <p>
              Journal{" "}
              <span className="break-all font-mono">{s.journalRef}</span>
            </p>
          </div>
        </section>
      )}
    </>
  );
}
