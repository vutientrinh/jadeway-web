import { Download } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import {
  EmptyState,
  ErrorState,
  Money,
  PageHeader,
} from "../../../components/shared";
import { Button } from "../../../components/ui/button";
import { DateField } from "../../../components/ui/date-field";
import { Field } from "../../../components/ui/field";
import { FilterPills } from "../../admin-marketplace/components";
import { usePaymentsByDay } from "../api";
import { downloadCsv, paymentsByDayCsv, paymentsByDayFileName } from "../csv";

const METHODS = [
  { value: "ALL", label: "Any method" },
  { value: "WALLET", label: "Wallet" },
  { value: "VIETQR", label: "VietQR" },
];

/** Finance report: payments by day for a date range, with CSV export. */
export default function FinanceReportPage() {
  const [params, setParams] = useSearchParams();
  const method = params.get("method") ?? "ALL";
  const report = usePaymentsByDay({
    from: params.get("from") || undefined,
    to: params.get("to") || undefined,
    method: method === "ALL" ? undefined : method,
  });
  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value && value !== "ALL") next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };
  const data = report.data;
  return (
    <>
      <PageHeader
        title="Payments by day"
        description="Payment attempts and money moved per day. Volume counts successful payments only."
        action={
          <Button
            variant="secondary"
            disabled={!data || data.rows.length === 0}
            onClick={() =>
              data &&
              downloadCsv(paymentsByDayFileName(data), paymentsByDayCsv(data))
            }
          >
            <Download size={16} aria-hidden="true" /> Export CSV
          </Button>
        }
      />
      <section className="space-y-4 border-t border-border pt-4">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="From" className="w-44">
            <DateField
              value={params.get("from") ?? data?.from ?? ""}
              onChange={(e) => set("from", e.target.value)}
            />
          </Field>
          <Field label="To" className="w-44">
            <DateField
              value={params.get("to") ?? data?.to ?? ""}
              onChange={(e) => set("to", e.target.value)}
            />
          </Field>
          <FilterPills
            label="Payment method"
            options={METHODS}
            value={method}
            onChange={(value) => set("method", value)}
          />
        </div>
        {report.isError ? (
          <ErrorState
            message={
              report.error instanceof Error
                ? report.error.message
                : "Unable to load the report"
            }
            retry={() => void report.refetch()}
          />
        ) : report.isLoading || !data ? (
          <div role="status" className="space-y-2">
            <span className="sr-only">Loading report</span>
            {[0, 1, 2, 3, 4].map((n) => (
              <div key={n} className="h-10 rounded-sm skeleton" />
            ))}
          </div>
        ) : data.rows.length === 0 ? (
          <EmptyState
            illustration="empty-queue"
            title="No payments in this range"
            description="Try a wider date range or another method."
          />
        ) : (
          <div className="overflow-x-auto border-y border-border">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">
                Payments by day from {data.from} to {data.to}
              </caption>
              <thead className="bg-muted text-muted-foreground">
                <tr>
                  <th scope="col" className="p-3">
                    Date
                  </th>
                  {[
                    "Attempts",
                    "Succeeded",
                    "Failed",
                    "Expired",
                    "Cancelled",
                  ].map((h) => (
                    <th key={h} scope="col" className="p-3 text-right">
                      {h}
                    </th>
                  ))}
                  <th scope="col" className="p-3 text-right">
                    Volume
                  </th>
                  <th scope="col" className="p-3 text-right">
                    Refunded
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r.date} className="border-t border-border">
                    <th scope="row" className="p-3 font-medium">
                      <time dateTime={r.date}>{r.date}</time>
                    </th>
                    <td className="p-3 text-right tabular-nums">{r.intents}</td>
                    <td className="p-3 text-right tabular-nums">
                      {r.succeeded}
                    </td>
                    <td className="p-3 text-right tabular-nums">{r.failed}</td>
                    <td className="p-3 text-right tabular-nums">{r.expired}</td>
                    <td className="p-3 text-right tabular-nums">
                      {r.cancelled}
                    </td>
                    <td className="p-3 text-right">
                      <Money amount={r.volume} />
                    </td>
                    <td className="p-3 text-right">
                      <Money amount={r.refunded} />
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-border font-semibold">
                <tr>
                  <th scope="row" className="p-3">
                    Total
                  </th>
                  <td className="p-3 text-right tabular-nums">
                    {data.totals.intents}
                  </td>
                  <td className="p-3 text-right tabular-nums">
                    {data.totals.succeeded}
                  </td>
                  <td className="p-3 text-right tabular-nums">
                    {data.totals.failed}
                  </td>
                  <td className="p-3 text-right tabular-nums">
                    {data.totals.expired}
                  </td>
                  <td className="p-3 text-right tabular-nums">
                    {data.totals.cancelled}
                  </td>
                  <td className="p-3 text-right">
                    <Money amount={data.totals.volume} />
                  </td>
                  <td className="p-3 text-right">
                    <Money amount={data.totals.refunded} />
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
