import { useReducedMotion } from "motion/react";

/**
 * Motion tokens (DESIGN.md §5, DESIGN-PLAN-v2 §6.1) in seconds for `motion`.
 * The CSS twins are `--duration-*`, `--ease-*`, `--stagger` in index.css; keep the two in sync.
 * Every animation takes its time and easing from here; none above `slow` except `hero`.
 */
export const duration = {
  fast: 0.12,
  base: 0.2,
  slow: 0.32,
  hero: 0.9,
} as const;

type Bezier = [number, number, number, number];
export const ease: { standard: Bezier; exit: Bezier } = {
  standard: [0.2, 0, 0, 1],
  exit: [0.3, 0, 1, 1],
};

/** Delay per item and the cap: item 9 and later appear with item 8. */
export const stagger = { step: 0.03, max: 8 } as const;

/** Reduced motion: 120 ms cross-fade, no movement. */
export const reducedTransition = {
  duration: duration.fast,
  ease: ease.standard,
};

export { useReducedMotion };

/** Delay for the nth item of a staggered list (seconds). */
export function staggerDelay(index: number): number {
  return Math.min(Math.max(index, 0), stagger.max) * stagger.step;
}
