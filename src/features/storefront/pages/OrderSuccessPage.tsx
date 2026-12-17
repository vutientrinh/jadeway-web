import { Link, useLocation, useParams } from "react-router-dom";
import { Button } from "../../../components/ui/button";
import { Stagger, StaggerItem } from "../../../components/motion/Stagger";
import { Illustration } from "../../../components/brand/Illustration";
import { ErrorState } from "../../../components/shared";
import { useShopperOrders } from "../../commerce/api";
import type { CheckoutResult } from "../../commerce/types";
import { ListSkeleton } from "../components/States";
import { SuccessMoment } from "../components/SuccessMoment";
import { Amount } from "../components/Amount";
import { sumMoney } from "../lib";
import { type } from "../type";

/** W-18 Order success. Uses the checkout result when present, else loads the seller orders. */
export default function OrderSuccessPage() {
  const { orderId = "" } = useParams();
  const location = useLocation();
  const fromCheckout = (location.state as { checkout?: CheckoutResult } | null)
    ?.checkout;
  const orders = useShopperOrders({ parentOrderId: orderId, size: 100 });
  const fetched = (orders.data?.content ?? []).filter(
    (o) => o.parentOrderId === orderId,
  );
  const sellerOrders =
    fromCheckout?.parentOrderId === orderId
      ? fromCheckout.sellerOrders
      : fetched.map((o) => ({
          id: o.id,
          orderNumber: o.orderNumber,
          seller: o.seller,
          total: o.total,
        }));

  if (!sellerOrders.length) {
    if (orders.isError)
      return (
        <ErrorState
          message="Could not load your order."
          retry={() => void orders.refetch()}
        />
      );
    if (orders.isLoading)
      return <ListSkeleton rows={2} label="Loading order" />;
    return (
      <div className="py-10">
        <h1 className={type.h1}>Order not found</h1>
        <Link to="/me/orders" className="mt-4 inline-block text-primary">
          View my orders
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header>
        <SuccessMoment>
          <Illustration
            name="success-order"
            size="md"
            className="justify-start"
          />
        </SuccessMoment>
        <h1 className={`mt-6 ${type.h1}`}>Order placed and paid</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {fromCheckout ? `Order ${fromCheckout.orderNumber}. ` : ""}
          Each seller ships separately and confirms within 24 hours.
        </p>
      </header>
      <Stagger
        as="ul"
        className="divide-y divide-border border-y border-border"
      >
        {sellerOrders.map((o, index) => (
          <StaggerItem
            as="li"
            index={index}
            key={o.id}
            className="flex flex-wrap items-center gap-3 py-3"
          >
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{o.seller.name}</span>
              <code className="font-mono text-xs text-muted-foreground">
                {o.orderNumber}
              </code>
            </span>
            <Amount amount={o.total} />
            <Link
              to={`/me/orders/${o.id}`}
              className="inline-flex min-h-11 items-center text-sm text-primary hover:underline"
            >
              Track
            </Link>
          </StaggerItem>
        ))}
      </Stagger>
      <p className="flex flex-wrap items-baseline justify-between gap-x-4">
        <span className="font-medium">Total paid</span>
        <Amount
          amount={sumMoney(sellerOrders.map((o) => o.total))}
          className={type.h2}
        />
      </p>
      <div className="flex flex-wrap gap-2">
        <Button asChild>
          <Link to="/me/orders?status=TO_SHIP">View orders</Link>
        </Button>
        <Button variant="secondary" asChild>
          <Link to="/">Continue shopping</Link>
        </Button>
      </div>
    </div>
  );
}
