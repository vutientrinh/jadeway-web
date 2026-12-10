import { AnimatePresence, motion } from "motion/react";
import { Loader2 } from "lucide-react";
import {
  duration,
  ease,
  reducedTransition,
  useReducedMotion,
} from "../../lib/motion";

export type SaveState = "dirty" | "saving" | "saved";

const label: Record<SaveState, string> = {
  dirty: "Unsaved changes",
  saving: "Saving…",
  saved: "All changes saved",
};

/**
 * Save feedback for the product editor (TASK-030 B): the status cross-fades between states, the check
 * draws itself and the text flashes success once when a save lands (`savedKey` > 0 = a real save in this
 * session; the pristine "All changes saved" on load stays still). Polite live region for screen readers.
 * Reduced motion: 120 ms cross-fade, no draw, no flash.
 */
export function SaveStatus({
  state,
  savedKey,
  className = "",
}: {
  state: SaveState;
  savedKey: number;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const fade = reduced
    ? reducedTransition
    : { duration: duration.fast, ease: ease.standard };
  const justSaved = state === "saved" && savedKey > 0 && !reduced;
  return (
    <span
      role="status"
      aria-live="polite"
      className={`inline-flex min-h-6 items-center gap-1.5 text-sm ${className}`}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={state === "saved" ? `saved-${savedKey}` : state}
          initial={{ opacity: 0, y: reduced ? 0 : 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={fade}
          className={`inline-flex items-center gap-1.5 text-muted-foreground ${justSaved ? "save-flash" : ""}`}
        >
          {state === "saving" && (
            <Loader2
              size={14}
              aria-hidden="true"
              className="motion-safe:animate-spin"
            />
          )}
          {state === "dirty" && (
            <span
              aria-hidden="true"
              className="size-1.5 rounded-full bg-warning"
            />
          )}
          {state === "saved" && (
            <svg
              width="14"
              height="14"
              viewBox="0 0 14 14"
              fill="none"
              aria-hidden="true"
              className="text-success"
            >
              <motion.path
                d="M2.5 7.5 5.5 10.5 11.5 3.5"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={{ pathLength: savedKey > 0 && !reduced ? 0 : 1 }}
                animate={{ pathLength: 1 }}
                transition={{
                  duration: duration.base,
                  ease: ease.standard,
                  delay: duration.fast,
                }}
              />
            </svg>
          )}
          {label[state]}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
