import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { ApiError } from "../../banking/client";
import { useAuth } from "../../banking/AuthContext";
import {
  ErrorState,
  KeyValueList,
  Money,
  PageHeader,
  PaymentMethod,
} from "../../../components/shared";
import {
  useAdminReturn,
  useAdminReturnMessage,
  useDecideReturn,
} from "../../commerce/api";
import {
  PhotoGrid,
  ReturnItemsList,
  ReturnMessages,
  ReturnStatusBadge,
  ReturnTimeline,
} from "../../storefront/components/ReturnParts";
import { REASON_LABEL, isOpenReturn } from "../../storefront/returns";
import { NotFound, ReasonDialog, Section } from "../components";

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });

/** A-16 Return detail: whole timeline and messages, Decide Refund / Release (ADMIN, SUPPORT). */
export default function ReturnDetailPage() {
  const { id = "" } = useParams();
  const { user } = useAuth();
  const ret = useAdminReturn(id);
  const decide = useDecideReturn();
  const message = useAdminReturnMessage();
  const [outcome, setOutcome] = useState<"REFUND" | "RELEASE">();
  const [messageError, setMessageError] = useState<string>();
  const canWrite = !!user?.roles.some((role) =>
    ["ADMIN", "SUPPORT"].includes(role),
  );

  if (ret.isError)
    return ret.error instanceof ApiError && ret.error.status === 404 ? (
      <NotFound what="Return" back="/admin/marketplace/returns" />
    ) : (
      <ErrorState retry={() => void ret.refetch()} />
    );
  if (ret.isLoading || !ret.data)
    return (
      <div role="status" className="space-y-3">
        <span className="sr-only">Loading return</span>
        <div className="h-8 w-1/3 rounded bg-muted motion-safe:animate-pulse" />
        <div className="h-60 rounded bg-muted motion-safe:animate-pulse" />
      </div>
    );
  const r = ret.data;
  const disputed = r.status === "DISPUTED";

  async function send(text: string) {
    setMessageError(undefined);
    try {
      await message.mutateAsync({ id: r.id, text });
    } catch (err) {
      setMessageError(
        err instanceof Error ? err.message : "Could not send the message.",
      );
      throw err;
    }
  }

  return (
    <>
      <Link
        to="/admin/marketplace/returns"
        className="text-sm text-primary hover:underline"
      >
        Returns and disputes
      </Link>
      <PageHeader
        title={`Return ${r.returnNumber}`}
        description={`${r.seller.name} · ${r.customer.name} (${r.customer.phone})`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <ReturnStatusBadge status={r.status} />
            {disputed && canWrite && (
              <>
                <button
                  type="button"
                  onClick={() => setOutcome("REFUND")}
                  className="min-h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90"
                >
                  Refund buyer
                </button>
                <button
                  type="button"
                  onClick={() => setOutcome("RELEASE")}
                  className="min-h-10 rounded-md border border-input px-4 text-sm font-medium hover:bg-muted"
                >
                  Release to seller
                </button>
              </>
            )}
          </div>
        }
      />
      {disputed && !canWrite && (
        <p role="status" className="mb-4 text-sm text-muted-foreground">
          Your role can read disputes but not decide them.
        </p>
      )}
      <div className="space-y-8">
        <div className="grid gap-8 xl:grid-cols-3">
          <Section title="Return">
            <KeyValueList
              items={[
                {
                  label: "Order",
                  value: (
                    <Link
                      className="font-mono text-primary hover:underline"
                      to={`/admin/marketplace/orders/${r.sellerOrderId}`}
                    >
                      {r.orderNumber}
                    </Link>
                  ),
                },
                {
                  label: "Customer",
                  value: (
                    <Link
                      className="text-primary hover:underline"
                      to={`/admin/marketplace/customers/${r.customer.id}`}
                    >
                      {r.customer.name}
                    </Link>
                  ),
                },
                { label: "Seller", value: r.seller.name },
                { label: "Reason", value: REASON_LABEL[r.reason] },
                {
                  label: "Payment",
                  value: <PaymentMethod method={r.paymentMethod} />,
                },
                {
                  label: "Refund amount",
                  value: <Money amount={r.refundAmount} />,
                },
                {
                  label: "Refund to",
                  value: r.refundTo === "WALLET" ? "Wallet" : "Original method",
                },
                {
                  label: "Refund status",
                  value: r.refund
                    ? r.refund.status === "SUCCEEDED"
                      ? `Refunded${r.refund.journalRef ? ` (${r.refund.journalRef})` : ""}`
                      : "Pending"
                    : "None",
                },
                { label: "Requested", value: when(r.createdAt) },
              ]}
            />
          </Section>
          <Section title="Buyer’s request">
            {r.comment ? (
              <p className="text-sm">{r.comment}</p>
            ) : (
              <p className="text-sm text-muted-foreground">No details.</p>
            )}
            <div className="mt-3">
              <PhotoGrid photos={r.photos} />
            </div>
          </Section>
          <Section title="Dispute">
            {r.rejectionReason && (
              <p className="text-sm">
                <span className="block text-xs text-muted-foreground">
                  Seller’s reason
                </span>
                {r.rejectionReason}
              </p>
            )}
            {r.dispute ? (
              <div className="mt-3 space-y-2 text-sm">
                <p>
                  <span className="block text-xs text-muted-foreground">
                    Buyer’s note, {when(r.dispute.openedAt)}
                  </span>
                  {r.dispute.note}
                </p>
                {r.dispute.outcome && (
                  <p className="rounded-md bg-muted p-3">
                    <span className="block text-xs font-medium text-muted-foreground">
                      Decision:{" "}
                      {r.dispute.outcome === "REFUND"
                        ? "refund the buyer"
                        : "release to the seller"}
                      {r.dispute.decidedAt && `, ${when(r.dispute.decidedAt)}`}
                    </span>
                    {r.dispute.decisionNote}
                  </p>
                )}
              </div>
            ) : (
              !r.rejectionReason && (
                <p className="text-sm text-muted-foreground">
                  This return was not disputed.
                </p>
              )
            )}
          </Section>
        </div>
        <Section title="Items">
          <ReturnItemsList items={r.items} />
        </Section>
        <div className="grid gap-8 lg:grid-cols-2">
          <Section title="Timeline">
            <ReturnTimeline timeline={r.timeline} />
          </Section>
          <Section title="Messages">
            <ReturnMessages
              messages={r.messages}
              me="SUPPORT"
              onSend={canWrite && isOpenReturn(r.status) ? send : undefined}
              sending={message.isPending}
              error={messageError}
            />
          </Section>
        </div>
      </div>
      <ReasonDialog
        open={!!outcome}
        onOpenChange={(open) => !open && setOutcome(undefined)}
        title={
          outcome === "REFUND"
            ? `Refund ${r.customer.name}?`
            : `Release to ${r.seller.name}?`
        }
        description={
          outcome === "REFUND" ? (
            <>
              The buyer is refunded <Money amount={r.refundAmount} /> from
              escrow and the order becomes refunded. This cannot be undone.
            </>
          ) : (
            "The return is closed with no refund and the order goes back to delivered, so the seller can be paid. This cannot be undone."
          )
        }
        confirmLabel={
          outcome === "REFUND" ? "Refund buyer" : "Release to seller"
        }
        destructive={false}
        reasons={
          outcome === "REFUND"
            ? ["Item not as described", "Seller did not respond"]
            : ["Item matches the listing", "No evidence of a defect"]
        }
        onConfirm={async (note) => {
          await decide.mutateAsync({ id: r.id, outcome: outcome!, note });
          toast.success(
            outcome === "REFUND" ? "Buyer refunded" : "Released to the seller",
          );
        }}
      />
    </>
  );
}
