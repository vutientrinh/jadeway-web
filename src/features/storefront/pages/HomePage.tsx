import { recentProducts } from "../recent";
import { Link } from "react-router-dom";
import { Button } from "../../../components/ui/button";
import { ErrorState } from "../../../components/shared";
import { useCampaigns, useCatalogHome } from "../../commerce/api";
import type { CatalogHome } from "../../commerce/types";
import { CategoryStrip } from "../components/CategoryStrip";
import { DealsCarousel } from "../components/DealsCarousel";
import { HeroCarousel, HeroSkeleton } from "../components/HeroCarousel";
import { HomeInfoStrip, PopularStores } from "../components/InfoCards";
import { PriceTag } from "../components/PriceTag";
import { ProductGrid } from "../components/ProductGrid";
import { ProductGridSkeleton } from "../components/States";
import { discountPercent } from "../lib";
import { type } from "../type";

/**
 * Hero slot (S-07, TASK-029 A3): the campaign carousel from `GET /campaigns`. Without campaigns
 * (none, or the request failed) it falls back to the deepest discount of the day, so the slot
 * always shows a real product and price.
 */
function Hero({ home }: { home: CatalogHome }) {
  const campaigns = useCampaigns();
  if (campaigns.isLoading) return <HeroSkeleton />;
  if (campaigns.data?.length)
    return <HeroCarousel campaigns={campaigns.data.slice(0, 3)} />;
  const top = home.deals
    .filter((p) => p.inStock)
    .sort(
      (a, b) =>
        (discountPercent(b.price, b.compareAtPrice) ?? 0) -
        (discountPercent(a.price, a.compareAtPrice) ?? 0),
    )[0];
  if (!top) return null;
  return (
    <section
      aria-labelledby="hero-title"
      className="grid items-center gap-4 overflow-hidden rounded-lg border border-border bg-card sm:grid-cols-[minmax(0,1fr)_minmax(0,240px)] lg:grid-cols-[minmax(0,1fr)_320px]"
    >
      <div className="order-2 space-y-3 p-4 sm:order-1 sm:p-6">
        <p className="text-sm font-medium text-muted-foreground">
          Today’s top deal from {top.seller.name}
        </p>
        <h2 id="hero-title" className={`line-clamp-2 ${type.h2}`}>
          {top.name}
        </h2>
        <PriceTag
          price={top.price}
          compareAtPrice={top.compareAtPrice}
          size="lg"
        />
        <div className="flex flex-wrap gap-2">
          <Button asChild>
            <Link to={`/p/${top.slug}`}>View deal</Link>
          </Button>
          <Button variant="secondary" asChild>
            <a href="#deals-title">All deals</a>
          </Button>
        </div>
      </div>
      <Link
        to={`/p/${top.slug}`}
        tabIndex={-1}
        aria-hidden="true"
        className="order-1 block aspect-[16/9] bg-muted sm:order-2 sm:aspect-square"
      >
        <img src={top.imageUrl} alt="" className="h-full w-full object-cover" />
      </Link>
    </section>
  );
}

/** W-10 Home: categories, hero, deals carousel, recommended (no repeats). */
export default function HomePage() {
  const home = useCatalogHome();
  const recent = recentProducts();
  const dealIds = new Set(home.data?.deals.map((p) => p.id));
  const recommended =
    home.data?.recommended.filter((p) => !dealIds.has(p.id)) ?? [];
  return (
    <div className="space-y-8">
      {/* Search lives in the shopper header at every width (TASK-028 S1), so none here. */}
      <h1 className={type.h1}>Shop</h1>
      {home.isError ? (
        <ErrorState
          message="Could not load the store. Check your connection and try again."
          retry={() => void home.refetch()}
        />
      ) : home.isLoading || !home.data ? (
        <ProductGridSkeleton label="Loading the store" />
      ) : (
        <>
          <CategoryStrip
            categories={home.data.categories.filter((c) => !c.parentId)}
          />
          <Hero home={home.data} />
          {home.data.deals.length > 0 && (
            <section aria-labelledby="deals-title" className="scroll-mt-4">
              <div className="mb-3 flex items-baseline justify-between gap-4">
                <h2 id="deals-title" className={type.h3}>
                  Deals
                </h2>
                <Link
                  to="/search?sort=price_asc"
                  className="inline-flex min-h-11 items-center text-sm text-primary hover:underline"
                >
                  See all
                </Link>
              </div>
              <DealsCarousel products={home.data.deals} label="Deals" />
            </section>
          )}
          {recent.length > 0 && (
            <section>
              <h2 className={type.h3 + " mb-3"}>Recently viewed</h2>
              <DealsCarousel products={recent} label="Recently viewed" />
            </section>
          )}
          <PopularStores
            products={[...home.data.deals, ...home.data.recommended]}
          />
          {recommended.length > 0 && (
            <section aria-labelledby="recommended-title">
              <h2 id="recommended-title" className={`mb-3 ${type.h3}`}>
                Recommended for you
              </h2>
              <ProductGrid
                products={recommended}
                label="Recommended products"
              />
            </section>
          )}
          <HomeInfoStrip returnWindowDays={home.data.returnWindowDays} />
        </>
      )}
    </div>
  );
}
