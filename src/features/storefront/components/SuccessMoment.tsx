import { motion } from "motion/react";
import type { ReactNode } from "react";
import {
  duration,
  ease,
  reducedTransition,
  useReducedMotion,
} from "../../../lib/motion";

/**
 * The payment / order success moment (TASK-030 C): the illustration settles in from 88 % to full
 * size over the `hero` token (the one place besides the carousel allowed to exceed `slow`).
 * Reduced motion: 120 ms cross-fade, no scale. Decorative only; copy next to it is unchanged.
 */
export function SuccessMoment({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      initial={{ opacity: 0, scale: reduced ? 1 : 0.88 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={
        reduced
          ? reducedTransition
          : { duration: duration.hero, ease: ease.standard }
      }
      style={{ transformOrigin: "left center" }}
    >
      {children}
    </motion.div>
  );
}
