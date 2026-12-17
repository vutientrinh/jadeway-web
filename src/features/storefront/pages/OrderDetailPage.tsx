import { useState, type FormEvent } from "react";
import { ArrowLeft, CalendarCheck } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { Button } from "../../../components/ui/button";
import { Radio } from "../../../components/ui/radio";
import { ApiError } from "../../banking/client";
import {
  ErrorState,
  KeyValueList,
  PaymentMethod,
  StatusBadge,
} from "../../../components/shared";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../../components/ui/dialog";
import {
  useReturn,
  useCompleteDueOrders,
  useShopperOrder,
  useShopperOrderAction,
} from "../../commerce/api";
import type { OrderDetail } from "../../commerce/types";
import {
  OrderActivity,
  OrderDetailSkeleton,
  OrderItemRow,
} from "../components/OrderDetailParts";
import { OrderProgress } from "../components/OrderProgress";
import { OrderSummary } from "../components/OrderSummary";
import { StoreNotFound } from "../components/States";
import { errorMessage } from "../hooks";
import { formatOrderDate, formatOrderDateTime, sumMoney } from "../lib";
import { type } from "../type";

import { Amount } from "../components/Amount";
import Big from "big.js";
function Refund({ id }: { id: string }) {
  const result = useReturn(id);
  if (result.isError)
    return (
      <ErrorState
        message="Could not load refund."
        retry={() => void result.refetch()}
      />
    );
  if (!result.data) return <p role="status">Loading refund...</p>;
  const r = result.data;
  if (r.refund?.status !== "SUCCEEDED") return <p>Refund pending</p>;
  const items = sumMoney(
    r.items.map((i) => new Big(i.unitPrice).times(i.quantity).toFixed()),
  );
  const shipping = new Big(r.refund.amount).minus(items);
  return (
    <section className="space-y-3 rounded-lg border border-border p-4">
      <h2 className="font-semibold">Refund breakdown</h2>
      <KeyValueList
        items={[
          { label: "Items", value: <Amount amount={items} /> },
          { label: "Shipping", value: <Amount amount={shipping.toFixed()} /> },
          {
            label: "Total refunded",
            value: <Amount amount={r.refund.amount} />,
          },
          {
            label: "Refunded to",
            value:
              r.refundTo === "WALLET" ? "Wallet" : "Original payment method",
          },
        ]}
      />
    </section>
  );
}
const REASONS = [
  "Changed my mind",
  "Ordered by mistake",
  "Found a better price",
  "Delivery takes too long",
];

function CancelDialog({
  order,
  open,
  onOpenChange,
}: {
  order: OrderDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const action = useShopperOrderAction();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string>();
  function close() {
    setReason("");
    setError(undefined);
    onOpenChange(false);
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (action.isPending) return;
    if (!reason) {
      setError("Choose a reason.");
      return;
    }
    setError(undefined);
    try {
      await action.mutateAsync({ id: order.id, action: "cancel", reason });
      toast.success(`Order ${order.orderNumber} cancelled`);
      close();
    } catch (err) {
      setError(errorMessage(err, "Could not cancel the order."));
    }
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !action.isPending) close();
      }}
    >
      <DialogContent>
        <DialogTitle>Cancel order {order.orderNumber}?</DialogTitle>
        <DialogDescription className="mt-2 text-sm text-muted-foreground">
          {order.status === "PENDING_PAYMENT"
            ? "The payment is cancelled and the items go back on sale."
            : "Your payment goes back to your wallet."}
        </DialogDescription>
        <form onSubmit={(e) => void submit(e)} className="mt-4 space-y-3">
          <fieldset disabled={action.isPending}>
            <legend className="mb-2 text-sm font-medium">Reason</legend>
            {REASONS.map((r) => (
              <Radio
                key={r}
                name="cancel-reason"
                value={r}
                checked={reason === r}
                onChange={() => setReason(r)}
                label={r}
                className="w-full"
              />
            ))}
          </fieldset>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              disabled={action.isPending}
              onClick={close}
            >
              Keep order
            </Button>
            <Button
              type="submit"
              variant="destructive"
              disabled={action.isPending}
              loading={action.isPending}
            >
              Cancel order
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** W-20 Order detail: progress, next step with help, items, one activity list, payment. */
/** Dev only: runs the daily job that completes DELIVERED orders after the return window. */
function CompleteDueTool() {
  const run = useCompleteDueOrders();
  return (
    <div className="rounded-md border border-dashed border-border p-3 text-sm">
      <p className="text-muted-foreground">
        Developer tools (the daily job is not running in the mock)
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button
          variant="secondary"
          disabled={run.isPending}
          onClick={() =>
            run.mutate(true, {
              onSuccess: (r) =>
                toast.success(`Completed ${r.completed} due orders`),
            })
          }
        >
          Complete due orders (skip return window)
        </Button>
      </div>
    </div>
  );
}

export default function OrderDetailPage() {
  const { id = "" } = useParams();
  const order = useShopperOrder(id);
  const action = useShopperOrderAction();
  const [cancelOpen, setCancelOpen] = useState(false);

  if (order.isError)
    return order.error instanceof ApiError && order.error.status === 404 ? (
      <StoreNotFound
        title="Order not found"
        description="It may belong to another account, or the link is incomplete."
        to="/me/orders"
        linkLabel="View my orders"
      />
    ) : (
      <ErrorState
        message="Could not load this order."
        retry={() => void order.refetch()}
      />
    );
  if (order.isLoading || !order.data) return <OrderDetailSkeleton />;

  const o = order.data;
  const can = (a: (typeof o.actions)[number]) => o.actions.includes(a);
  const itemsTotal = sumMoney(o.items.map((i) => i.lineTotal));
  const hasActions =
    can("PAY") ||
    can("CONFIRM_RECEIVED") ||
    can("CANCEL") ||
    can("RETURN") ||
    !!o.returnId;

  async function confirmReceived() {
    try {
      await action.mutateAsync({ id: o.id, action: "confirm-received" });
      toast.success("Thanks! The order completes when the return window ends.");
    } catch (err) {
      toast.error(errorMessage(err, "Could not confirm."));
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link
            to="/me/orders"
            className="inline-flex min-h-11 items-center gap-1 text-sm text-primary hover:underline"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            My orders
          </Link>
          <h1 className={type.h2}>
            Order{" "}
            <code className="font-mono text-[0.85em] font-semibold">
              {o.orderNumber}
            </code>
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            <Link
              to={`/shop/${o.seller.slug}`}
              className="font-medium text-foreground hover:underline"
            >
              {o.seller.name}
            </Link>
            , placed{" "}
            <time dateTime={o.createdAt}>
              {formatOrderDateTime(o.createdAt)}
            </time>
          </p>
        </div>
        <StatusBadge status={o.status} />
      </header>
      {o.status === "DELIVERED" && o.receivedConfirmedAt && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-lg border border-border bg-card p-4 text-sm"
        >
          <CalendarCheck
            size={20}
            aria-hidden="true"
            className="mt-0.5 shrink-0 text-success"
          />
          <div className="space-y-0.5">
            <p className="font-medium">Received</p>
            <p className="text-muted-foreground">
              Order completes on{" "}
              <time dateTime={o.completesAt} className="text-foreground">
                {formatOrderDate(o.completesAt ?? o.receivedConfirmedAt)}
              </time>
              , when the return window ends.
            </p>
          </div>
        </div>
      )}
      {import.meta.env.DEV && o.status === "DELIVERED" && <CompleteDueTool />}

      <section aria-label="Progress" className="border-y border-border py-4">
        <OrderProgress status={o.status} timeline={o.timeline} />
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <div className="space-y-8">
          <section aria-labelledby="items-title">
            <h2 id="items-title" className={`mb-3 ${type.h3}`}>
              Items
            </h2>
            <ul className="divide-y divide-border border-y border-border">
              {o.items.map((item, i) => (
                <OrderItemRow key={`${item.name}-${i}`} item={item} />
              ))}
            </ul>
          </section>
          <OrderActivity order={o} />
        </div>

        <div className="space-y-6 lg:sticky lg:top-4">
          {hasActions && (
            <section
              aria-labelledby="next-step-title"
              id="confirm"
              className="space-y-3 rounded-lg border border-border bg-card p-4"
            >
              <h2 id="next-step-title" className="font-semibold">
                Next step
              </h2>
              {can("PAY") && (
                <>
                  <p className="text-sm text-muted-foreground">
                    Your items are reserved until the payment window closes.
                  </p>
                  <Button asChild className="w-full">
                    <Link to={`/pay/${o.payment.intentId}`}>Pay now</Link>
                  </Button>
                </>
              )}
              {can("CONFIRM_RECEIVED") && (
                <>
                  <p
                    id="confirm-help"
                    className="text-sm text-muted-foreground"
                  >
                    Confirming tells us the order arrived. The seller is paid
                    when the return window ends. Only confirm when you have all
                    items and they are as described.
                  </p>
                  <Button
                    aria-describedby="confirm-help"
                    disabled={action.isPending}
                    loading={action.isPending}
                    onClick={() => void confirmReceived()}
                    className="w-full"
                  >
                    Confirm received
                  </Button>
                </>
              )}
              {can("RETURN") && (
                <Button variant="secondary" asChild className="w-full">
                  <Link to={`/me/returns/new?order=${o.id}`}>Return items</Link>
                </Button>
              )}
              {o.returnId && (
                <Button variant="secondary" asChild className="w-full">
                  <Link to={`/me/returns/${o.returnId}`}>View return</Link>
                </Button>
              )}
              {can("CANCEL") && (
                <Button
                  variant="secondary"
                  onClick={() => setCancelOpen(true)}
                  className="w-full"
                >
                  Cancel order
                </Button>
              )}
            </section>
          )}
          <OrderSummary
            title="Payment"
            itemCount={o.itemCount}
            itemsTotal={itemsTotal}
            shippingTotal={o.shippingFee}
            discount={o.discount}
            total={o.total}
          >
            <KeyValueList
              items={[
                {
                  label: "Method",
                  value: <PaymentMethod method={o.payment.method} />,
                },
                {
                  label: "Status",
                  value: <StatusBadge status={o.payment.status} />,
                },
                ...(o.payment.paidAt
                  ? [
                      {
                        label: "Paid",
                        value: formatOrderDateTime(o.payment.paidAt),
                      },
                    ]
                  : []),
              ]}
            />
          </OrderSummary>
          {o.status === "REFUNDED" && o.returnId && <Refund id={o.returnId} />}
          <section
            aria-labelledby="address-title"
            className="border-t border-border pt-4 text-sm"
          >
            <h2 id="address-title" className="mb-2 font-semibold">
              Delivery address
            </h2>
            <p className="font-medium">
              {o.shippingAddress.recipient}{" "}
              <span className="font-normal text-muted-foreground">
                {o.shippingAddress.phone}
              </span>
            </p>
            <p className="text-muted-foreground">{o.shippingAddress.address}</p>
          </section>
        </div>
      </div>
      <CancelDialog order={o} open={cancelOpen} onOpenChange={setCancelOpen} />
    </div>
  );
}
