import { motion, type HTMLMotionProps } from "motion/react";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ElementType,
  type RefObject,
} from "react";
import {
  duration,
  ease,
  reducedTransition,
  staggerDelay,
  useReducedMotion,
} from "../../lib/motion";

/** How long after the wrapper mounts an item that mounts still counts as "first load". */
const FIRST_LOAD_MS = 1000;

/** `once` ids already played this session (a remount for a tab or page change must not replay). */
const played = new Set<string>();

const StaggerContext = createContext<RefObject<boolean> | null>(null);

/**
 * List/grid wrapper: its `StaggerItem` children fade up 30 ms apart, 8 at most, **on first load only**
 * (DESIGN.md §5). Mount it when the data exists (after the skeleton). Rows that mount later (a refetch,
 * "load more", a sort) are plain; give the wrapper a new `key` to replay it on purpose, or pass `once`
 * to play it only the first time that id is seen in the session.
 * Under reduced motion items cross-fade over 120 ms with no stagger and no movement.
 */
export function Stagger({
  as: Tag = "div",
  once,
  children,
  ...props
}: ComponentProps<"div"> & {
  as?: ElementType;
  /** Stable id (e.g. the route): after the first time it plays, later mounts stay still this session. */
  once?: string;
}) {
  const live = useRef(!once || !played.has(once));
  useEffect(() => {
    if (once) played.add(once);
    const timer = window.setTimeout(() => {
      live.current = false;
    }, FIRST_LOAD_MS);
    return () => window.clearTimeout(timer);
  }, [once]);
  return (
    <StaggerContext.Provider value={live}>
      <Tag {...props}>{children}</Tag>
    </StaggerContext.Provider>
  );
}

/** One row/card of a `Stagger`. `index` is its position (the map index). */
export function StaggerItem({
  as = "div",
  index,
  children,
  ...props
}: Omit<HTMLMotionProps<"div">, "initial" | "animate" | "transition"> & {
  as?: "div" | "li" | "tr" | "section" | "article";
  index: number;
}) {
  const live = useContext(StaggerContext);
  const [animate] = useState(() => live?.current ?? false);
  const reduced = useReducedMotion();
  const Tag = motion[as] as typeof motion.div;
  if (!animate) return <Tag {...props}>{children}</Tag>;
  return (
    <Tag
      {...props}
      initial={{ opacity: 0, y: reduced ? 0 : 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={
        reduced
          ? reducedTransition
          : {
              duration: duration.base,
              ease: ease.standard,
              delay: staggerDelay(index),
            }
      }
    >
      {children}
    </Tag>
  );
}
