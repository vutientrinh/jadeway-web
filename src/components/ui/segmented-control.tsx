import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Link, type To } from "react-router-dom";
import { cn } from "../../lib/utils";

export interface Segment {
  value: string;
  label: ReactNode;
  /** Number shown after the label; omit while loading. */
  count?: number;
  /** Accessible name override (e.g. "New (1 order)"). Defaults to the visible text. */
  accessibleName?: string;
  /** Link target (URL state). Only used in `nav` mode. */
  to?: To;
}

const segmentBase =
  "inline-flex h-9 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full px-4 text-sm font-medium text-muted-foreground " +
  "transition-[background-color,color,box-shadow,transform] duration-[120ms] ease-[cubic-bezier(.2,0,0,1)] motion-reduce:transition-none " +
  "hover:text-foreground active:translate-y-px focus-visible:outline-none focus-visible:[box-shadow:var(--focus-ring)]";
const segmentActive = "text-foreground hover:text-foreground";

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Nav mode scrolls sideways when the tabs do not fit; fade the clipped edge so the cut-off tab
 * reads as "more this way" instead of a layout bug.
 */
function useScrollEdges() {
  const navRef = useRef<HTMLElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });
  const updateEdges = useCallback(() => {
    const el = navRef.current;
    if (!el) return;
    const start = Math.abs(el.scrollLeft) > 1;
    const end = Math.abs(el.scrollLeft) + el.clientWidth < el.scrollWidth - 1;
    setEdges((prev) =>
      prev.start === start && prev.end === end ? prev : { start, end },
    );
  }, []);
  useLayoutEffect(() => {
    updateEdges();
    if (typeof ResizeObserver === "undefined" || !navRef.current) return;
    const observer = new ResizeObserver(updateEdges);
    observer.observe(navRef.current);
    return () => observer.disconnect();
  }, [updateEdges]);
  const fade = (on: boolean) => (on ? "transparent, #000 28px" : "#000, #000");
  const edgeMask =
    edges.start || edges.end
      ? {
          maskImage: `linear-gradient(to right, ${fade(edges.start)}, #000 calc(100% - 28px), ${edges.end ? "transparent" : "#000"})`,
        }
      : undefined;
  return { navRef, updateEdges, edgeMask };
}

/**
 * One pill that slides to the selected segment (transform + width, 200 ms). Measured from the
 * segments' `offsetLeft` / `offsetWidth` relative to the track, so it is RTL safe. First paint,
 * resize and font load place it without animation; reduced motion is always instant.
 */
function useSlidingIndicator(selectedIndex: number, dep: unknown) {
  const track = useRef<HTMLDivElement>(null);
  const items = useRef<(HTMLElement | null)[]>([]);
  const [box, setBox] = useState<{ x: number; w: number } | null>(null);
  const [animate, setAnimate] = useState(false);
  const measure = useCallback(
    (instant: boolean) => {
      const el = items.current[selectedIndex];
      if (!el) return setBox(null);
      if (instant) setAnimate(false);
      setBox((prev) =>
        prev && prev.x === el.offsetLeft && prev.w === el.offsetWidth
          ? prev
          : { x: el.offsetLeft, w: el.offsetWidth },
      );
      if (instant)
        requestAnimationFrame(() =>
          requestAnimationFrame(() => setAnimate(true)),
        );
    },
    [selectedIndex],
  );
  const placed = useRef(false);
  useLayoutEffect(() => {
    measure(!placed.current);
    placed.current = true;
  }, [measure, dep]);
  useEffect(() => {
    const node = track.current;
    if (!node) return;
    const again = () => measure(true);
    const observer =
      typeof ResizeObserver === "undefined"
        ? undefined
        : new ResizeObserver(again);
    observer?.observe(node);
    items.current.forEach((item) => item && observer?.observe(item));
    void document.fonts?.ready.then(again);
    return () => observer?.disconnect();
  }, [measure, dep]);
  const style = box
    ? {
        width: box.w,
        transform: `translateX(${box.x}px)`,
        transition:
          animate && !prefersReducedMotion()
            ? "transform 200ms cubic-bezier(.2,0,0,1), width 200ms cubic-bezier(.2,0,0,1)"
            : "none",
      }
    : { opacity: 0, transition: "none" };
  return { track, items, style };
}

/**
 * Filter tabs / status queue: `muted` track, the selected segment is a `--field` pill with `--shadow-xs`.
 * `mode="radio"` (default): radiogroup, one tab stop, arrow keys move the selection.
 * `mode="nav"`: a navigation strip of links (when a segment has `to`) or buttons carrying `aria-current`.
 */
export function SegmentedControl({
  segments,
  value,
  onValueChange,
  label,
  mode = "radio",
  className,
}: {
  segments: Segment[];
  value: string;
  onValueChange?: (value: string) => void;
  label: string;
  mode?: "radio" | "nav";
  className?: string;
}) {
  const refs = useRef<(HTMLElement | null)[]>([]);
  const radio = mode === "radio";
  const selectedIndex = segments.findIndex((s) => s.value === value);
  const {
    track: trackRef,
    items: itemRefs,
    style: indicatorStyle,
  } = useSlidingIndicator(selectedIndex, segments.length);
  const { navRef, updateEdges, edgeMask } = useScrollEdges();
  const onKeyDown = (event: KeyboardEvent) => {
    if (!radio) return;
    const keys: Record<string, number> = {
      ArrowRight: 1,
      ArrowDown: 1,
      ArrowLeft: -1,
      ArrowUp: -1,
    };
    let next: number | undefined;
    const current = segments.findIndex((s) => s.value === value);
    if (event.key in keys)
      next = (current + keys[event.key] + segments.length) % segments.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = segments.length - 1;
    if (next === undefined) return;
    event.preventDefault();
    onValueChange?.(segments[next].value);
    refs.current[next]?.focus();
  };
  const items = segments.map((s, i) => {
    const active = s.value === value;
    const name =
      s.accessibleName ??
      (s.count === undefined ? undefined : `${String(s.label)} (${s.count})`);
    const content = (
      <>
        {s.label}
        {s.count !== undefined && (
          <span
            aria-hidden="true"
            className={cn(
              "min-w-5 rounded-full px-1.5 text-center text-xs tabular-nums",
              active
                ? "bg-primary-soft text-primary"
                : "bg-[color-mix(in_oklch,var(--foreground)_8%,transparent)]",
            )}
          >
            {s.count}
          </span>
        )}
      </>
    );
    const className = cn(segmentBase, "relative z-10", active && segmentActive);
    if (radio)
      return (
        <button
          key={s.value}
          ref={(node) => {
            refs.current[i] = node;
            itemRefs.current[i] = node;
          }}
          type="button"
          role="radio"
          aria-checked={active}
          aria-label={name}
          tabIndex={
            active || (!segments.some((x) => x.value === value) && i === 0)
              ? 0
              : -1
          }
          onClick={() => onValueChange?.(s.value)}
          className={className}
        >
          {content}
        </button>
      );
    return s.to !== undefined ? (
      <Link
        key={s.value}
        ref={(node) => {
          itemRefs.current[i] = node;
        }}
        to={s.to}
        aria-current={active ? "page" : undefined}
        aria-label={name}
        className={className}
      >
        {content}
      </Link>
    ) : (
      <button
        key={s.value}
        ref={(node) => {
          itemRefs.current[i] = node;
        }}
        type="button"
        aria-current={active ? "page" : undefined}
        aria-label={name}
        onClick={() => onValueChange?.(s.value)}
        className={className}
      >
        {content}
      </button>
    );
  });
  const track =
    "relative inline-flex w-max items-center gap-1 rounded-full bg-muted p-1";
  const indicator = (
    <span
      aria-hidden="true"
      data-testid="segmented-indicator"
      className="pointer-events-none absolute inset-y-1 left-0 z-0 rounded-full bg-field [box-shadow:var(--shadow-xs)]"
      style={indicatorStyle}
    />
  );
  return radio ? (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKeyDown}
      ref={trackRef}
      className={cn(track, className)}
    >
      {indicator}
      {items}
    </div>
  ) : (
    <nav
      aria-label={label}
      ref={navRef}
      onScroll={updateEdges}
      style={edgeMask}
      className={cn(
        "relative -mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden",
        className,
      )}
    >
      <div ref={trackRef} className={track}>
        {indicator}
        {items}
      </div>
    </nav>
  );
}
