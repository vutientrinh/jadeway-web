import { useLayoutEffect, useState } from "react";
import { flushSync } from "react-dom";
import { useLocation, type Location } from "react-router-dom";

/**
 * Route changes through the View Transitions API (DESIGN.md §5, TASK-030).
 * Returns the location to render in `<Routes location={…}>`: the old page stays on screen until the
 * browser has snapshotted it, then the new one is swapped in inside `document.startViewTransition`.
 * The CSS (`.route-content` in index.css) cross-fades + rises only `<main>`; reduced motion gets a
 * 120 ms cross-fade. Without the API (Firefox before 144, jsdom) or when only the query string
 * changes (filters, search term) the new location renders at once, so nothing waits.
 */
export function useRouteTransition(): Location {
  const location = useLocation();
  const [shown, setShown] = useState(location);
  const supported =
    typeof document !== "undefined" &&
    typeof document.startViewTransition === "function";
  const samePath = shown.pathname === location.pathname;

  useLayoutEffect(() => {
    if (!supported || shown.pathname === location.pathname) return;
    document.startViewTransition(() => {
      flushSync(() => setShown(location));
    });
    // `shown` is intentionally left out: this runs per navigation, not per swap.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location, supported]);

  return !supported || samePath ? location : shown;
}
