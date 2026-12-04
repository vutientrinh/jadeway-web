import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { ApiError } from "../../banking/client";
import { ConfirmDialog, ErrorState } from "../../../components/shared";
import {
  useCancelReturn,
  useEscalateReturn,
  useReturn,
  useReturnMessage,
} from "../../commerce/api";
import type { ReturnDetail } from "../../commerce/types";
import { Amount } from "../components/Amount";
import {
  PhotoGrid,
  ReturnItemsList,
  ReturnMessages,
  ReturnStatusBadge,
  ReturnTimeline,
} from "../components/ReturnParts";
import { REASON_LABEL } from "../returns";
import { ListSkeleton, StoreNotFound } from "../components/States";
import { errorMessage } from "../hooks";
import { formatOrderDateTime } from "../lib";
import { type } from "../type";

function NextStep({ data }: { data: ReturnDetail }) {
  switch (data.status) {
    case "REQUESTED":
      return (
        <p>
          Waiting for the seller to decide
          {data.sellerDeadline && (
            <>
              {" "}
              by{" "}
              <time dateTime={data.sellerDeadline}>
                {formatOrderDateTime(data.sellerDeadline)}
              </time>
            </>
          )}
          . If they do not answer in time, the return is approved automatically.
        </p>
      );
    case "APPROVED":
      return (
        <p>
          The seller approved your return. Pack the items and send them back.
          The refund is released when the seller confirms they received them.
        </p>
      );
    case "REJECTED":
      return (
        <p>
          The seller rejected this return. If you disagree, send it to support
          and we will review both sides.
        </p>
      );
    case "DISPUTED":
      return (
        <p>
          Support is reviewing this return. You will be notified when they
          decide.
        </p>
      );
    case "REFUNDED":
      return (
        <p>
          <Amount
            amount={data.refund?.amount ?? data.refundAmount}
            tone="success"
          />{" "}
          was refunded to your{" "}
          {data.refundTo === "WALLET" ? "wallet" : "original payment method"}.
        </p>
      );
    case "CLOSED":
      return (
        <p>
          Support closed this return without a refund
          {data.dispute?.decisionNote ? `: ${data.dispute.decisionNote}` : "."}
        </p>
      );
    case "CANCELLED":
      return <p>You cancelled this return.</p>;
  }
}

/** W-22 Return detail: status, timeline, messages, dispute and refund. Polls while the return is open. */
export default function ReturnDetailPage() {
  const { id = "" } = useParams();
  const ret = useReturn(id);
  const cancel = useCancelReturn();
  const message = useReturnMessage();
  const escalate = useEscalateReturn();
  const [cancelOpen, setCancelOpen] = useState(false);
  const [escalateOpen, setEscalateOpen] = useState(false);
  const [messageError, setMessageError] = useState<string>();

  if (ret.isError)
    return ret.error instanceof ApiError && ret.error.status === 404 ? (
      <StoreNotFound
        title="Return not found"
        description="It may belong to another account, or the link is incomplete."
        to="/me/orders?tab=RETURNS"
        linkLabel="View my returns"
      />
    ) : (
      <ErrorState
        message="Could not load this return."
        retry={() => void ret.refetch()}
      />
    );
  if (ret.isLoading || !ret.data)
    return <ListSkeleton rows={3} label="Loading return" />;

  const r = ret.data;
  const can = (a: ReturnDetail["actions"][number]) => r.actions.includes(a);

  async function doCancel() {
    try {
      await cancel.mutateAsync(r.id);
      toast.success("Return cancelled");
    } catch (err) {
      toast.error(errorMessage(err, "Could not cancel the return."));
    }
  }
  async function doEscalate(note?: string) {
    try {
      await escalate.mutateAsync({ id: r.id, note: note ?? "" });
      toast.success("Sent to support");
    } catch (err) {
      toast.error(errorMessage(err, "Could not send this to support."));
    }
  }
  async function send(text: string) {
    setMessageError(undefined);
    try {
      await message.mutateAsync({ id: r.id, text });
    } catch (err) {
      setMessageError(errorMessage(err, "Could not send the message."));
      throw err;
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link
            to="/me/orders?tab=RETURNS"
            className="inline-flex min-h-11 items-center gap-1 text-sm text-primary hover:underline"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            My returns
          </Link>
          <h1 className={type.h2}>
            Return{" "}
            <code className="font-mono text-[0.85em] font-semibold">
              {r.returnNumber}
            </code>
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Order{" "}
            <Link
              to={`/me/orders/${r.orderId}`}
              className="font-mono text-foreground hover:underline"
            >
              {r.orderNumber}
            </Link>{" "}
            from{" "}
            <Link
              to={`/shop/${r.seller.slug}`}
              className="font-medium text-foreground hover:underline"
            >
              {r.seller.name}
            </Link>
            , requested{" "}
            <time dateTime={r.createdAt}>
              {formatOrderDateTime(r.createdAt)}
            </time>
          </p>
        </div>
        <ReturnStatusBadge status={r.status} />
      </header>

      <section
        aria-label="What happens next"
        aria-live="polite"
        className="space-y-3 rounded-lg border border-border bg-card p-4 text-sm"
      >
        <NextStep data={r} />
        {r.rejectionReason && (
          <p className="rounded-md bg-muted p-3">
            <span className="block text-xs font-medium text-muted-foreground">
              Seller’s reason
            </span>
            {r.rejectionReason}
          </p>
        )}
        {(can("CANCEL") || can("ESCALATE")) && (
          <div className="flex flex-wrap gap-2">
            {can("CANCEL") && (
              <button
                type="button"
                onClick={() => setCancelOpen(true)}
                disabled={cancel.isPending}
                className="min-h-11 rounded-md border border-input px-4 text-sm font-medium hover:bg-muted disabled:opacity-50"
              >
                Cancel return
              </button>
            )}
            {can("ESCALATE") && (
              <button
                type="button"
                onClick={() => setEscalateOpen(true)}
                disabled={escalate.isPending}
                className="min-h-11 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
              >
                Ask support to review
              </button>
            )}
          </div>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <div className="space-y-8">
          <section aria-labelledby="return-items">
            <h2 id="return-items" className={`mb-3 ${type.h3}`}>
              Items
            </h2>
            <ReturnItemsList items={r.items} />
          </section>
          <section aria-labelledby="return-activity">
            <h2 id="return-activity" className={`mb-3 ${type.h3}`}>
              Activity
            </h2>
            <ReturnTimeline timeline={r.timeline} />
          </section>
          <section aria-labelledby="return-messages">
            <h2 id="return-messages" className={`mb-3 ${type.h3}`}>
              Messages
            </h2>
            <ReturnMessages
              messages={r.messages}
              me="SHOPPER"
              onSend={can("MESSAGE") ? send : undefined}
              sending={message.isPending}
              error={messageError}
            />
          </section>
        </div>

        <div className="space-y-6 lg:sticky lg:top-4">
          <section
            aria-labelledby="return-refund"
            className="space-y-2 rounded-lg border border-border bg-card p-4 text-sm"
          >
            <h2 id="return-refund" className="font-semibold">
              Refund
            </h2>
            <dl className="space-y-1">
              <div className="flex justify-between gap-2">
                <dt className="text-muted-foreground">Amount</dt>
                <dd>
                  <Amount amount={r.refundAmount} />
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted-foreground">Refund to</dt>
                <dd>
                  {r.refundTo === "WALLET" ? "My wallet" : "Original payment"}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted-foreground">Status</dt>
                <dd>
                  {r.refund
                    ? r.refund.status === "SUCCEEDED"
                      ? "Refunded"
                      : "In progress"
                    : "Not refunded yet"}
                </dd>
              </div>
            </dl>
            <p className="text-xs text-muted-foreground">
              Shipping fees are not refunded.
            </p>
          </section>

          <section
            aria-labelledby="return-reason"
            className="space-y-2 border-t border-border pt-4 text-sm"
          >
            <h2 id="return-reason" className="font-semibold">
              Your request
            </h2>
            <p>{REASON_LABEL[r.reason]}</p>
            {r.comment && <p className="text-muted-foreground">{r.comment}</p>}
            <PhotoGrid photos={r.photos} />
          </section>

          {r.dispute && (
            <section
              aria-labelledby="return-dispute"
              className="space-y-2 border-t border-border pt-4 text-sm"
            >
              <h2 id="return-dispute" className="font-semibold">
                Dispute
              </h2>
              <p className="text-muted-foreground">
                Opened{" "}
                <time dateTime={r.dispute.openedAt}>
                  {formatOrderDateTime(r.dispute.openedAt)}
                </time>
              </p>
              <p>{r.dispute.note}</p>
              {r.dispute.outcome && (
                <p className="rounded-md bg-muted p-3">
                  <span className="block text-xs font-medium text-muted-foreground">
                    Support decision:{" "}
                    {r.dispute.outcome === "REFUND"
                      ? "refund approved"
                      : "no refund"}
                  </span>
                  {r.dispute.decisionNote}
                </p>
              )}
            </section>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        title="Cancel this return?"
        description="The seller will no longer see your request. You can start a new return while the return window is open."
        confirmLabel="Cancel return"
        destructive
        onConfirm={() => void doCancel()}
      />
      <ConfirmDialog
        open={escalateOpen}
        onOpenChange={setEscalateOpen}
        title="Ask support to review?"
        description="Support reads both sides and decides whether to refund you. Tell them why you disagree with the seller."
        confirmLabel="Send to support"
        reason={{
          label: "Why do you disagree?",
          required: true,
          placeholder: "For example: the item was never used.",
        }}
        onConfirm={(note) => void doEscalate(note)}
      />
    </div>
  );
}
