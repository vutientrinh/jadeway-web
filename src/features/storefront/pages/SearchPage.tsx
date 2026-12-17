import { useState } from "react";
import { Button } from "../../../components/ui/button";
import { Select } from "../../../components/ui/select";
import { SlidersHorizontal, X } from "lucide-react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ErrorState } from "../../../components/shared";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "../../../components/ui/dialog";
import {
  useCatalogOptions,
  useCatalogProducts,
  useCategories,
} from "../../commerce/api";
import { CategoryBreadcrumb } from "../components/CategoryBreadcrumb";
import { CategoryStrip } from "../components/CategoryStrip";
import { FacetPanel } from "../components/FacetPanel";
import { Pager } from "../components/Pager";
import { ProductGrid } from "../components/ProductGrid";
import { NoResults, ProductGridSkeleton } from "../components/States";
import { activeFacetCount, type Facets } from "../lib";
import { type } from "../type";

const SORTS = [
  { value: "relevance", label: "Relevance" },
  { value: "best_selling", label: "Best selling" },
  { value: "newest", label: "Newest" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
];
const PAGE_SIZE = 24;
const FACET_KEYS = ["sellerSlug", "minPrice", "maxPrice", "minRating"] as const;

/**
 * W-11 Search (`/search?q=&category=…`) and W-12 Category (`/c/:slug`, same page pre-filtered,
 * with sub-categories). Every filter, the sort and the page live in the URL.
 */
export default function SearchPage() {
  const { slug } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const categories = useCategories();

  const q = params.get("q") ?? "";
  const sort = params.get("sort") ?? "relevance";
  const page = Math.max(0, Number(params.get("page")) || 0);
  const list = params.get("view") === "list";
  const catalog = useCatalogOptions();
  const facets: Facets = {
    category: slug ?? params.get("category") ?? params.get("cat") ?? undefined,
    sellerSlug: params.get("sellerSlug") ?? undefined,
    minPrice: params.get("minPrice") ?? undefined,
    maxPrice: params.get("maxPrice") ?? undefined,
    minRating: params.get("minRating") ?? undefined,
  };
  const products = useCatalogProducts({
    q: q || undefined,
    category: facets.category,
    sellerSlug: facets.sellerSlug,
    minPrice: facets.minPrice,
    maxPrice: facets.maxPrice,
    minRating: facets.minRating,
    sort,
    page,
    size: PAGE_SIZE,
  });

  const allCategories = categories.data ?? [];
  const current = allCategories.find((c) => c.slug === facets.category);
  const subCategories = current
    ? allCategories.filter((c) => c.parentId === current.id)
    : [];

  function apply(next: Facets, nextSort = sort, nextPage = 0) {
    const search = new URLSearchParams();
    if (list) search.set("view", "list");
    if (q) search.set("q", q);
    for (const key of FACET_KEYS) if (next[key]) search.set(key, next[key]!);
    if (nextSort !== "relevance") search.set("sort", nextSort);
    if (nextPage) search.set("page", String(nextPage));
    if (slug) {
      // Category page: changing the category changes the path.
      const target = next.category ? `/c/${next.category}` : "/search";
      if (next.category !== slug) {
        navigate(`${target}${search.size ? `?${search}` : ""}`);
        return;
      }
    } else if (next.category) search.set("category", next.category);
    setParams(search);
  }
  const clear = () => {
    setFiltersOpen(false);
    apply({}, "relevance");
  };

  const filterCount = activeFacetCount(facets);
  const title = current
    ? current.name
    : q
      ? `Results for “${q}”`
      : "All products";
  const panel = (idPrefix: string) => (
    <>
      {catalog.isError && (
        <ErrorState
          message="Could not load sellers."
          retry={() => void catalog.refetch()}
        />
      )}
      {catalog.isLoading && <p role="status">Loading sellers...</p>}
      <FacetPanel
        idPrefix={idPrefix}
        categories={allCategories}
        sellers={catalog.data}
        value={facets}
        onChange={(next) => {
          setFiltersOpen(false);
          apply(next);
        }}
        onClear={clear}
      />
    </>
  );

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          {/* Sub-category pages show where they sit; a top level's h1 already says it. */}
          {slug && current?.parentId && (
            <CategoryBreadcrumb
              slug={current.slug}
              name={current.name}
              current
            />
          )}
          <h1 className={type.h1}>{title}</h1>
          {products.data && (
            <p
              className="mt-1 text-sm text-muted-foreground"
              aria-live="polite"
            >
              {products.data.totalElements}{" "}
              {products.data.totalElements === 1 ? "product" : "products"}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            onClick={() => setFiltersOpen(true)}
            className="lg:hidden"
            leadingIcon={<SlidersHorizontal size={16} aria-hidden="true" />}
          >
            Filters{filterCount ? ` (${filterCount})` : ""}
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              const next = new URLSearchParams(params);
              if (list) next.delete("view");
              else next.set("view", "list");
              setParams(next);
            }}
          >
            {list ? "Grid view" : "List view"}
          </Button>
          <label className="flex items-center gap-2">
            <span className="shrink-0 whitespace-nowrap text-base text-muted-foreground">
              Sort by
            </span>
            <Select
              value={sort}
              onChange={(e) => apply(facets, e.target.value)}
              wrapperClassName="w-auto"
            >
              {SORTS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </Select>
          </label>
        </div>
      </header>
      {subCategories.length > 0 && (
        <CategoryStrip categories={subCategories} label="Sub-categories" />
      )}
      <div className="lg:grid lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-8">
        <aside aria-label="Filters" className="hidden lg:block">
          {panel("facet")}
        </aside>
        <section aria-label="Search results" className="min-w-0">
          {products.isError ? (
            <ErrorState
              message="Could not load products."
              retry={() => void products.refetch()}
            />
          ) : products.isLoading || !products.data ? (
            <ProductGridSkeleton />
          ) : products.data.content.length === 0 ? (
            <NoResults query={q} onClear={clear} />
          ) : (
            <>
              <ProductGrid
                className={
                  list
                    ? "grid gap-3 [&_article]:flex-row [&_article>a]:w-2/5 [&_article>a]:max-w-48 [&_article>div]:min-w-0 [&_article>div]:pt-3 [&_article>div]:max-w-md [&_article]:items-center [&_article>a]:pb-3"
                    : undefined
                }
                products={products.data.content}
                label="Products"
              />
              <Pager
                page={products.data.page}
                totalPages={products.data.totalPages}
                onPage={(p) => apply(facets, sort, p)}
              />
            </>
          )}
        </section>
      </div>
      <Dialog open={filtersOpen} onOpenChange={setFiltersOpen}>
        <DialogContent>
          <DialogTitle className="sr-only">Filters</DialogTitle>
          {panel("facet-sheet")}
          <Button
            variant="secondary"
            onClick={() => setFiltersOpen(false)}
            className="mt-4 w-full"
            leadingIcon={<X size={16} aria-hidden="true" />}
          >
            Close filters
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
