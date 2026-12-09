import { Check, Minus } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../../lib/utils";

/**
 * Native checkbox: 18 px, radius `sm`, `--input` outline, `primary` when checked. The whole row
 * (label included) is the 44 px target. Pass `label`, or `aria-label` when the label sits elsewhere.
 */
export function Checkbox({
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
      <span className="relative inline-flex size-[18px] shrink-0">
        <input
          type="checkbox"
          className="peer size-[18px] cursor-[inherit] appearance-none rounded-sm border border-input bg-field transition-[background-color,border-color,box-shadow] duration-[120ms] hover:border-control-border-hover checked:border-primary checked:bg-primary indeterminate:border-primary indeterminate:bg-primary focus-visible:[box-shadow:var(--focus-ring)] focus-visible:outline-none focus-visible:border-ring motion-reduce:transition-none"
          {...props}
        />
        <Check
          size={12}
          strokeWidth={3.5}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 m-auto hidden text-primary-foreground peer-checked:block peer-indeterminate:hidden"
        />
        <Minus
          size={12}
          strokeWidth={3.5}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 m-auto hidden text-primary-foreground peer-indeterminate:block"
        />
      </span>
      {label}
    </label>
  );
}
