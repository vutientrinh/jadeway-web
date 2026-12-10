import { Money, PageHeader } from "../../components/shared";
import {
  useFinanceRefunds,
  useFinanceSummary,
  usePaymentsByDay,
} from "../backoffice/api";
import { Metric, MetricGrid, Panel, PanelGrid, Row } from "./parts";

const isoDay = (offset: number) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export default function FinanceHome() {
  const summary = useFinanceSummary(),
    refunds = useFinanceRefunds({ status: "PENDING", size: 5 }),
    byDay = usePaymentsByDay({ from: isoDay(-6), to: isoDay(0) });
  return (
    <>
      <PageHeader
        title="Finance home"
        description="Money moving through the platform, last 30 days."
      />
      <MetricGrid>
        <Metric
          label="Payment volume, 30 days"
          query={summary}
          value={(s) => <Money amount={s.paymentVolume30d} />}
          detail={(s) => plural(s.succeeded30d, "successful payment")}
          to="/admin/finance/reports"
        />
        <Metric
          label="Escrow held"
          query={summary}
          value={(s) => <Money amount={s.escrowHeld} />}
          detail={() => "Waiting for delivery"}
          to="/admin/ledger"
        />
        <Metric
          label="Refunds pending"
          query={summary}
          value={(s) => <Money amount={s.refundsPending.amount} />}
          detail={(s) =>
            `${plural(s.refundsPending.count, "refund")} not yet credited`
          }
          to="/admin/finance/refunds?status=PENDING"
        />
        <Metric
          label="Failed or expired, 30 days"
          query={summary}
          value={(s) => s.failedOrExpired30d}
          detail={(s) =>
            s.failedOrExpired30d === 0 ? "None" : "Payments not collected"
          }
          to="/admin/finance/payments"
        />
      </MetricGrid>
      <PanelGrid>
        <Panel
          title="Refunds waiting to be credited"
          to="/admin/finance/refunds?status=PENDING"
          query={refunds}
          isEmpty={(d) => d.content.length === 0}
          emptyTitle="No refunds are waiting."
        >
          {(d) =>
            d.content.map((r) => (
              <Row
                key={r.id}
                to={`/admin/finance/refunds/${r.id}`}
                title={`${r.returnNumber} · ${r.customer.name}`}
                meta={`Order ${r.orderNumber}`}
                end={<Money amount={r.amount} size="small" />}
              />
            ))
          }
        </Panel>
        <Panel
          title="Payments by day"
          to="/admin/finance/reports"
          query={byDay}
          isEmpty={(d) => d.rows.length === 0}
          emptyTitle="No payments in the last 7 days."
          emptyIllustration="empty-statement"
        >
          {(d) =>
            [...d.rows]
              .reverse()
              .slice(0, 5)
              .map((r) => (
                <Row
                  key={r.date}
                  to="/admin/finance/reports"
                  title={r.date}
                  meta={`${plural(r.succeeded, "payment")} succeeded${r.failed + r.expired ? `, ${r.failed + r.expired} failed or expired` : ""}`}
                  end={<Money amount={r.volume} size="small" />}
                />
              ))
          }
        </Panel>
      </PanelGrid>
    </>
  );
}
