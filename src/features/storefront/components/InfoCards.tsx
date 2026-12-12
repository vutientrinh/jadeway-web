import type { ReactNode } from "react";
import {
  Lock,
  MapPin,
  RotateCcw,
  ShieldCheck,
  Store,
  Truck,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { Link } from "react-router-dom";
import { ErrorState } from "../../../components/shared";
import { Button } from "../../../components/ui/button";
import { SearchBar } from "./SearchBar";
import { useCategories, useShopperOrders } from "../../commerce/api";
import type {
  ProductDetail,
  ProductSummary,
  SellerRef,
} from "../../commerce/types";
import { useWalletBalance } from "../hooks";
import { Amount } from "./Amount";
import { RatingStars } from "./RatingStars";
import { formatOrderDateTime } from "../lib";
import { type } from "../type";

/** "Return within 7 days of delivery" (the number comes from the API; no number if absent). */
const returnWindow = (days?: number) =>
  days ? `${days} ${days === 1 ? "day" : "days"}` : undefined;

/** Icon + title + one line: the building block of every info strip / card here. */
function Fact({
  icon: Icon,
  title,
  children,
}: {
  icon: LucideIcon;
  title: string;
  children: ReactNode;
}) {
  return (
    <li className="flex items-start gap-3">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-muted text-primary">
        <Icon size={18} aria-hidden="true" />
      </span>
      <span className="min-w-0 text-sm">
        <span className="block font-medium">{title}</span>
        <span className="block text-muted-foreground">{children}</span>
      </span>
    </li>
  );
}

/** W-E1 Home: why buy here, between the product grid and the footer. */
export function HomeInfoStrip({
  returnWindowDays,
}: {
  returnWindowDays?: number;
}) {
  const days = returnWindow(returnWindowDays);
  return (
    <section
      aria-label="Shopping on Jadeway"
      className="rounded-lg border border-border bg-card p-4 md:p-6"
    >
      <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <Fact icon={ShieldCheck} title="Paid safely">
          Your money is held until you confirm the order.
        </Fact>
        <Fact icon={RotateCcw} title="Easy returns">
          {days
            ? `Return items within ${days} of delivery.`
            : "Return items after delivery if something is wrong."}
        </Fact>
        <Fact icon={Wallet} title="Wallet, no fees">
          Top up by VietQR for 0 ₫.
        </Fact>
        <Fact icon={Truck} title="Tracked delivery">
          Follow every parcel from the seller to your door.
        </Fact>
      </ul>
    </section>
  );
}

/** W-E2 Home: unique sellers of the products already on the page (no seller list endpoint). */
export function PopularStores({
  products,
  max = 6,
}: {
  products: ProductSummary[];
  max?: number;
}) {
  const sellers = new Map<string, SellerRef>();
  for (const p of products)
    if (!sellers.has(p.seller.id)) sellers.set(p.seller.id, p.seller);
  const list = [...sellers.values()].slice(0, max);
  if (!list.length) return null;
  return (
    <section aria-labelledby="stores-title">
      <h2 id="stores-title" className={`mb-3 ${type.h3}`}>
        Popular stores
      </h2>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((s) => (
          <li key={s.id}>
            <Link
              to={`/shop/${s.slug}`}
              className="flex min-h-16 items-center gap-3 rounded-lg border border-border bg-card p-3 hover:bg-muted"
            >
              <span
                aria-hidden="true"
                className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-muted font-semibold text-primary"
              >
                {s.name.slice(0, 2).toUpperCase()}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{s.name}</span>
                <span className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
                  <RatingStars rating={s.rating} size={12} />
                  <span className="inline-flex items-center gap-1">
                    <MapPin size={12} aria-hidden="true" />
                    {s.location}
                  </span>
                </span>
              </span>
              <Store
                size={16}
                aria-hidden="true"
                className="text-muted-foreground"
              />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** W-E3 PDP: delivery and returns, from the product's own estimate and the return window. */
export function DeliveryReturnsCard({ product }: { product: ProductDetail }) {
  const est = product.shippingEstimate;
  const days = returnWindow(product.returnWindowDays);
  return (
    <aside
      aria-labelledby="delivery-returns-title"
      className="space-y-4 rounded-lg border border-border bg-card p-4"
    >
      <h2 id="delivery-returns-title" className="font-semibold">
        Delivery and returns
      </h2>
      <ul className="space-y-4">
        <Fact icon={Truck} title="Delivery">
          {est ? (
            <>
              To {est.destination} in{" "}
              {est.minDays === est.maxDays
                ? `${est.minDays} days`
                : `${est.minDays}–${est.maxDays} days`}
              . Shipping from <Amount amount={est.fee} />.
            </>
          ) : (
            <>Ships from {product.seller.location}. Fees at checkout.</>
          )}
        </Fact>
        <Fact icon={RotateCcw} title="Returns">
          {days
            ? `Return within ${days} of delivery.`
            : "Return items after delivery if something is wrong."}
        </Fact>
        <Fact icon={ShieldCheck} title="Protected payment">
          Pay with wallet or VietQR. We hold your payment until you confirm.
        </Fact>
      </ul>
      <Link
        to="/help#buyer-protection"
        className="inline-flex min-h-11 items-center text-sm text-primary hover:underline"
      >
        Buyer protection
      </Link>
    </aside>
  );
}

/** W-E4 Cart: wallet balance chip and trust lines under the Check out button. */
export function CartTrust({ returnWindowDays }: { returnWindowDays?: number }) {
  const wallet = useWalletBalance();
  const days = returnWindow(returnWindowDays);
  return (
    <div className="mt-3 space-y-3">
      {wallet.data && (
        <Link
          to="/wallet/top-up"
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-card px-3 text-sm hover:bg-muted"
        >
          <Wallet size={16} aria-hidden="true" />
          <span>
            Wallet balance <Amount amount={wallet.data.availableBalance} />
          </span>
        </Link>
      )}
      <ul className="space-y-2 text-xs text-muted-foreground">
        <li className="flex items-start gap-2">
          <Lock size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
          Your payment is held until you confirm delivery.
        </li>
        {days && (
          <li className="flex items-start gap-2">
            <RotateCcw
              size={14}
              aria-hidden="true"
              className="mt-0.5 shrink-0"
            />
            Free returns within {days}.
          </li>
        )}
      </ul>
    </div>
  );
}

/** W-E11 Returns without an order: the last delivered orders that can still be returned. */
export function ReturnableOrders() {
  const orders = useShopperOrders({ status: "DELIVERED", size: 50 });
  const list = (orders.data?.content ?? [])
    .filter((o) => o.actions.includes("RETURN"))
    .slice(0, 3);
  return (
    <section aria-labelledby="returnable-title" className="mt-8 text-left">
      <h2 id="returnable-title" className={`mb-3 ${type.h3}`}>
        Orders you can return
      </h2>
      {orders.isLoading ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading your orders…
        </p>
      ) : orders.isError ? (
        <ErrorState
          message="Could not load your orders."
          retry={() => void orders.refetch()}
        />
      ) : list.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No delivered orders to return right now.
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-card">
          {list.map((o) => (
            <li
              key={o.id}
              className="flex flex-wrap items-center gap-3 p-3 text-sm"
            >
              <img
                src={o.itemsPreview[0]?.imageUrl}
                alt=""
                width={48}
                height={48}
                className="h-12 w-12 shrink-0 rounded-md bg-muted object-cover"
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">
                  {o.itemsPreview[0]?.name ?? o.orderNumber}
                </span>
                <span className="block text-xs text-muted-foreground">
                  <code className="font-mono">{o.orderNumber}</code> ·{" "}
                  {formatOrderDateTime(o.createdAt)}
                </span>
              </span>
              <Button variant="secondary" asChild>
                <Link to={`/me/returns/new?order=${o.id}`}>Return items</Link>
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Button variant="link" className="mt-2 px-0" asChild>
        <Link to="/me/orders">See all orders</Link>
      </Button>
    </section>
  );
}

/** W-E13 Not found: search box and top category chips. */
export function NotFoundShortcuts() {
  const categories = useCategories();
  const top = (categories.data ?? []).filter((c) => !c.parentId).slice(0, 4);
  return (
    <section
      aria-labelledby="nf-shortcuts"
      className="mx-auto mt-8 max-w-md space-y-3"
    >
      <h2 id="nf-shortcuts" className="font-semibold">
        Looking for something?
      </h2>
      <p className="text-sm text-muted-foreground">
        Search the shop or pick a category.
      </p>
      <SearchBar
        id="notfound-search"
        initialQuery=""
        landmarkLabel="Search from this page"
        inputLabel="Search the shop"
      />
      {top.length > 0 && (
        <ul className="flex flex-wrap justify-center gap-2">
          {top.map((c) => (
            <li key={c.id}>
              <Link
                to={`/c/${c.slug}`}
                className="inline-flex min-h-11 items-center rounded-full border border-border px-4 text-sm hover:bg-muted"
              >
                {c.name}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
