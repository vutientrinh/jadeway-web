import type { ComponentProps, ReactNode } from "react";
import { cn } from "../../lib/utils";
import { fieldBase, fieldHeights, type FieldSize } from "./field-styles";

export type InputProps = ComponentProps<"input"> & {
  fieldSize?: FieldSize;
  /** Icon or text inside the field, left side (search icon, country code). */
  leading?: ReactNode;
  /** Icon, button or unit inside the field, right side (clear, `₫`, show password). */
  trailing?: ReactNode;
  /** Classes for the wrapper around the field (width, margin); only used with `leading`/`trailing`. */
  wrapperClassName?: string;
};

/** Text field. Wrap it in `Field` for label, hint and error. */
export function Input({
  className,
  fieldSize = "md",
  leading,
  trailing,
  wrapperClassName,
  ...props
}: InputProps) {
  const input = (
    <input
      className={cn(
        fieldBase,
        fieldHeights[fieldSize],
        leading && "pl-10",
        trailing && "pr-10",
        className,
      )}
      {...props}
    />
  );
  if (!leading && !trailing) return input;
  return (
    <span className={cn("relative block w-full", wrapperClassName)}>
      {input}
      {leading && (
        <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted-foreground [&_svg]:size-4">
          {leading}
        </span>
      )}
      {trailing && (
        <span className="absolute inset-y-0 right-3 flex items-center gap-1 text-sm text-muted-foreground [&_svg]:size-4">
          {trailing}
        </span>
      )}
    </span>
  );
}
