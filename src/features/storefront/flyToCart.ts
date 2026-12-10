import { animate } from "motion/react";
import { duration, ease } from "../../lib/motion";

const reduced = () =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const visibleCenter = (el: Element) => {
  const r = el.getBoundingClientRect();
  return r.width && r.height
    ? { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    : null;
};

/**
 * Add-to-cart feedback (TASK-030 C): a small dot flies from the pressed control to the visible
 * cart link over the `slow` token, then the header badge bumps (that part lives in ShopperShell).
 * Purely decorative (`aria-hidden`); skipped under reduced motion or when no cart link is on screen.
 */
export function flyToCart(source: Element | null = document.activeElement) {
  if (!source || reduced()) return;
  const from = visibleCenter(source);
  const target = [...document.querySelectorAll('a[href="/cart"]')]
    .map(visibleCenter)
    .find(Boolean);
  if (!from || !target) return;
  const dot = document.createElement("span");
  dot.setAttribute("aria-hidden", "true");
  dot.className =
    "pointer-events-none fixed left-0 top-0 z-[100] size-4 rounded-full bg-primary";
  document.body.append(dot);
  const done = animate(
    dot,
    {
      x: [from.x - 8, target.x - 8],
      y: [from.y - 8, target.y - 8],
      scale: [1, 0.5],
      opacity: [1, 0.4],
    },
    { duration: duration.slow, ease: ease.standard },
  );
  void done.finished.finally(() => dot.remove());
}
