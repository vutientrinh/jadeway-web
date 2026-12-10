import { Link, useParams } from "react-router-dom";
import {
  ErrorState,
  KeyValueList,
  Money,
  PageHeader,
  PaymentMethod,
  RelativeTime,
  StatusBadge,
} from "../../../components/shared";
import { NotFound, Section } from "../../admin-marketplace/components";
import { ApiError } from "../../banking/client";
import { useFinancePayment } from "../api";

/** Finance: one payment intent with the orders it paid for and what happened to it. */
export default function FinancePaymentDetailPage() {
  const { id = "" } = useParams();
  const payment = useFinancePayment(id);
  if (payment.isError)
    return payment.error instanceof ApiError && payment.error.status === 404 ? (
      <NotFound what="Payment" back="/admin/finance/payments" />
    ) : (
      <ErrorState retry={() => void payment.refetch()} />
    );
  if (payment.isLoading || !payment.data)
    return (
      <div role="status" className="space-y-3">
        <span className="sr-only">Loading payment</span>
        <div className="h-8 w-1/3 rounded-sm skeleton" />
        <div className="h-40 rounded-sm skeleton" />
      </div>
    );
  const p = payment.data;
  return (
    <>
      <Link
        to="/admin/finance/payments"
        className="text-sm text-primary hover:underline"
      >
        Payments
      </Link>
      <PageHeader
        title={`Payment for ${p.orderNumber}`}
        description={`${p.customer.name}${p.customer.phone ? ` (${p.customer.phone})` : ""}`}
        action={<StatusBadge status={p.status} />}
      />
      <div className="space-y-8">
        <Section title="Payment">
          <KeyValueList
            items={[
              { label: "Amount", value: <Money amount={p.amount} /> },
              { label: "Method", value: <PaymentMethod method={p.method} /> },
              ...(p.failureReason
                ? [{ label: "Reason", value: p.failureReason }]
                : []),
              ...(p.reference
                ? [
                    {
                      label: "Reference",
                      value: <span className="font-mono">{p.reference}</span>,
                    },
                  ]
                : []),
              { label: "Created", value: <RelativeTime value={p.createdAt} /> },
              { label: "Expires", value: <RelativeTime value={p.expiresAt} /> },
            ]}
          />
        </Section>
        <Section title="Orders paid by this payment">
          <ul className="divide-y divide-border border-y border-border text-sm">
            {p.orders.map((o) => (
              <li
                key={o.id}
                className="flex flex-wrap items-center justify-between gap-3 py-2"
              >
                <span>
                  <span className="font-mono">{o.orderNumber}</span>
                  <span className="text-muted-foreground"> · {o.seller}</span>
                </span>
                <span className="flex items-center gap-3">
                  <StatusBadge status={o.status} />
                  <Money amount={o.total} />
                </span>
              </li>
            ))}
          </ul>
        </Section>
        <Section title="Timeline">
          <ol className="space-y-2 text-sm">
            {p.events.map((event, index) => (
              <li key={`${event.type}-${index}`} className="flex gap-3">
                <span className="w-44 shrink-0 font-medium">{event.type}</span>
                <span className="text-muted-foreground">
                  <RelativeTime value={event.at} /> · {event.summary}
                </span>
              </li>
            ))}
          </ol>
        </Section>
      </div>
    </>
  );
}
