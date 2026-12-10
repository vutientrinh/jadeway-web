import { cn } from "../../lib/utils";

/**
 * A value inside a known range (monthly limit used, storage). Themed with tokens in light and dark;
 * the browser's own `<progress>` ignores them. Use `role="meter"` (a measurement), not a task's
 * progress. `tone` turns warning/destructive as the value nears the max.
 */
export function Meter({
  value,
  max = 100,
  label,
  valueText,
  className,
}: {
  value: number;
  max?: number;
  /** Accessible name. */
  label: string;
  /** Spoken value, e.g. "4.2M of 10M used". */
  valueText?: string;
  className?: string;
}) {
  const safeMax = max > 0 ? max : 1;
  const clamped = Math.min(Math.max(value, 0), safeMax);
  const ratio = clamped / safeMax;
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={safeMax}
      aria-valuenow={clamped}
      aria-valuetext={valueText}
      className={cn(
        "h-2 w-full overflow-hidden rounded-full bg-muted",
        className,
      )}
    >
      <div
        aria-hidden="true"
        className={cn(
          "h-full rounded-full transition-[width] duration-[var(--duration-slow)] ease-[var(--ease-standard)]",
          ratio >= 1
            ? "bg-destructive"
            : ratio >= 0.9
              ? "bg-warning"
              : "bg-primary",
        )}
        style={{ width: `${ratio * 100}%` }}
      />
    </div>
  );
}
