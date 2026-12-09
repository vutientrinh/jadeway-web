import { ChevronDown } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";
import { fieldBase, fieldHeights, type FieldSize } from "./field-styles";

/** Native select with the shared field style. */
export function Select({
  className,
  children,
  fieldSize = "md",
  wrapperClassName,
  ...props
}: ComponentProps<"select"> & {
  fieldSize?: FieldSize;
  /** Classes for the wrapper (width, margin), e.g. `w-auto` inline next to a label. Default `block w-full`. */
  wrapperClassName?: string;
}) {
  return (
    <span className={cn("relative block w-full", wrapperClassName)}>
      <select
        className={cn(
          fieldBase,
          fieldHeights[fieldSize],
          "appearance-none pr-10",
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        size={16}
        aria-hidden="true"
        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"
      />
    </span>
  );
}
