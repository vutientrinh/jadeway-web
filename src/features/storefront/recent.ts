import type { ProductSummary } from "../commerce/types";
const key = "jadeway.recent";
export function recentProducts(): ProductSummary[] {
  try {
    const items: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(items)
      ? items
          .slice(0, 12)
          .filter(
            (p) =>
              p &&
              typeof p.id === "string" &&
              typeof p.name === "string" &&
              typeof p.slug === "string" &&
              typeof p.imageUrl === "string" &&
              /^\d+$/.test(p.price) &&
              typeof p.rating === "string" &&
              typeof p.seller?.location === "string",
          )
      : [];
  } catch {
    return [];
  }
}
export function rememberProduct(p: ProductSummary) {
  const {
    id,
    name,
    slug,
    imageUrl,
    price,
    rating,
    ratingCount,
    soldCount,
    seller,
    inStock,
    variantCount,
  } = p;
  try {
    localStorage.setItem(
      key,
      JSON.stringify(
        [
          {
            id,
            name,
            slug,
            imageUrl,
            price,
            rating,
            ratingCount,
            soldCount,
            seller,
            inStock,
            variantCount,
          },
          ...recentProducts().filter((item) => item.id !== id),
        ].slice(0, 12),
      ),
    );
  } catch {
    /* Storage may be unavailable. */
  }
}
export function clearRecent() {
  try {
    localStorage.removeItem(key);
  } catch {
    /* Storage may be unavailable. */
  }
}
