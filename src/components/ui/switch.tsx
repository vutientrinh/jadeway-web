import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";

/** On/off toggle (`role="switch"`), 36 × 20. Controlled: pass `checked` and `onCheckedChange`. */
export function Switch({
  checked,
  onCheckedChange,
  className,
  ...props
}: Omit<ComponentProps<"button">, "onChange"> & {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-[background-color,border-color,box-shadow] duration-[120ms] focus-visible:outline-none focus-visible:[box-shadow:var(--focus-ring)] disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none",
        // 44 px hit area without growing the visual
        "before:absolute before:-inset-3",
        checked
          ? "border-primary bg-primary"
          : "border-control-border bg-muted hover:border-control-border-hover",
        className,
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        className={cn(
          "inline-block size-4 rounded-full [box-shadow:var(--shadow-xs)] transition-transform duration-[120ms] motion-reduce:transition-none",
          checked
            ? "translate-x-[17px] bg-primary-foreground"
            : "translate-x-px bg-muted-foreground",
        )}
      />
    </button>
  );
}
