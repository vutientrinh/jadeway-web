import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { pageTitle } from "../config/brand";

/** Sets `document.title` to "<title> | Jadeway" (the bare brand name when there is no title). */
export function useDocumentTitle(title?: string) {
  useEffect(() => {
    document.title = pageTitle(title);
  }, [title]);
}

/**
 * Title for an area with a sidebar (Seller Center, Admin): "Products · Seller Center | Jadeway".
 * The longest link whose path prefixes the URL names the page, so detail pages (`/seller/products/7`)
 * keep their section; anything else shows just the area name.
 */
export function useAreaTitle(
  area: string,
  links: readonly { to: string; label: string }[],
) {
  const { pathname } = useLocation();
  const match = links
    .filter(
      ({ to }) =>
        pathname === to ||
        pathname.startsWith(to.endsWith("/") ? to : `${to}/`),
    )
    .sort((a, b) => b.to.length - a.to.length)[0];
  useDocumentTitle(match ? `${match.label} · ${area}` : area);
}
