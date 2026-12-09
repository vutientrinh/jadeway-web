import type { ComponentProps, ReactNode } from "react";
import { cn } from "../../lib/utils";

/** Native radio: 18 px, round, `--input` outline, primary dot when checked. Group radios with the same `name`. */
export function Radio({
  className,
  label,
  ...props
}: Omit<ComponentProps<"input">, "type"> & { label?: ReactNode }) {
  return (
    <label
      className={cn(
        "inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50",
        className,
      )}
    >
      <input
        type="radio"
        className="size-[18px] shrink-0 cursor-[inherit] appearance-none rounded-full border border-input bg-field transition-[background-color,border-color,box-shadow] duration-[120ms] hover:border-control-border-hover checked:border-primary checked:border-[5px] checked:bg-primary-foreground focus-visible:border-ring focus-visible:[box-shadow:var(--focus-ring)] focus-visible:outline-none motion-reduce:transition-none"
        {...props}
      />
      {label}
    </label>
  );
}
