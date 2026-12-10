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
import { humanLabel } from "../../../lib/labels";
import { NotFound, Section } from "../../admin-marketplace/components";
import { useAuth } from "../../banking/AuthContext";
import { ApiError } from "../../banking/client";
import { useAdminReturn } from "../../commerce/api";
import { NOTE_ROLES } from "../roles";

/** Read-only refund view for finance, built from the return it belongs to. */
export default function FinanceRefundDetailPage() {
  const { id = "" } = useParams();
  const { user } = useAuth();
  const ret = useAdminReturn(id);
  const canOpenReturn = !!user?.roles.some((r) => NOTE_ROLES.includes(r));
  if (ret.isError)
    return ret.error instanceof ApiError && ret.error.status === 404 ? (
      <NotFound what="Refund" back="/admin/finance/refunds" />
    ) : (
      <ErrorState retry={() => void ret.refetch()} />
    );
  if (ret.isLoading || !ret.data)
    return (
      <div role="status" className="space-y-3">
        <span className="sr-only">Loading refund</span>
        <div className="h-8 w-1/3 rounded-sm skeleton" />
        <div className="h-40 rounded-sm skeleton" />
      </div>
    );
  const r = ret.data;
  if (!r.refund)
    return <NotFound what="Refund" back="/admin/finance/refunds" />;
  const done = r.refund.status === "SUCCEEDED";
  return (
    <>
      <Link
        to="/admin/finance/refunds"
        className="text-sm text-primary hover:underline"
      >
        Refunds
      </Link>
      <PageHeader
        title={`Refund for ${r.returnNumber}`}
        description={`${r.seller.name} · ${r.customer.name} (${r.customer.phone})`}
        action={<StatusBadge status={done ? "REFUNDED" : "PENDING"} />}
      />
      <div className="space-y-8">
        <div className="grid gap-8 xl:grid-cols-2">
          <Section title="Refund">
            <KeyValueList
              items={[
                { label: "Amount", value: <Money amount={r.refund.amount} /> },
                {
                  label: "Refund to",
                  value: r.refundTo === "WALLET" ? "Wallet" : "Original method",
                },
                {
                  label: "Original payment",
                  value: <PaymentMethod method={r.paymentMethod} />,
                },
                {
                  label: "Ledger reference",
                  value: r.refund.journalRef ? (
                    <span className="font-mono">{r.refund.journalRef}</span>
                  ) : (
                    "Not posted yet"
                  ),
                },
              ]}
            />
          </Section>
          <Section title="Return">
            <KeyValueList
              items={[
                {
                  label: "Order",
                  value: <span className="font-mono">{r.orderNumber}</span>,
                },
                {
                  label: "Return status",
                  value: <StatusBadge status={r.status} />,
                },
                { label: "Reason", value: humanLabel(r.reason) },
                {
                  label: "Requested",
                  value: <RelativeTime value={r.createdAt} />,
                },
              ]}
            />
            {canOpenReturn && (
              <Link
                to={`/admin/marketplace/returns/${r.id}`}
                className="mt-2 inline-block text-sm text-primary hover:underline"
              >
                Open the return
              </Link>
            )}
          </Section>
        </div>
        <Section title="Items">
          <ul className="divide-y divide-border border-y border-border text-sm">
            {r.items.map((item) => (
              <li
                key={item.orderItemId}
                className="flex justify-between gap-4 py-2"
              >
                <span>
                  {item.name}
                  <span className="text-muted-foreground">
                    {" "}
                    · {item.variantLabel} × {item.quantity}
                  </span>
                </span>
                <Money amount={item.unitPrice} />
              </li>
            ))}
          </ul>
        </Section>
        <Section title="Timeline">
          <ol className="space-y-2 text-sm">
            {r.timeline.map((step, index) => (
              <li key={`${step.status}-${index}`} className="flex gap-3">
                <span className="w-28 shrink-0 font-medium">
                  {humanLabel(step.status)}
                </span>
                <span className="text-muted-foreground">
                  <RelativeTime value={step.at} /> · {humanLabel(step.actor)}
                  {step.note ? ` · ${step.note}` : ""}
                </span>
              </li>
            ))}
          </ol>
        </Section>
      </div>
    </>
  );
}
