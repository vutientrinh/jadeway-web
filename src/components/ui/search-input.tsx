import { Search, X } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";
import { Input } from "./input";
import type { FieldSize } from "./field-styles";

/** Field with the leading search icon and a clear button once there is text. Controlled. */
export function SearchInput({
  value,
  onValueChange,
  className,
  fieldSize,
  clearLabel = "Clear search",
  wrapperClassName,
  ...props
}: Omit<ComponentProps<"input">, "value" | "onChange" | "type"> & {
  value: string;
  onValueChange: (value: string) => void;
  fieldSize?: FieldSize;
  clearLabel?: string;
  /** Width and spacing of the whole control (icon + field); `className` styles the field itself. */
  wrapperClassName?: string;
}) {
  return (
    <Input
      type="text"
      enterKeyHint="search"
      fieldSize={fieldSize}
      wrapperClassName={wrapperClassName}
      value={value}
      onChange={(event) => onValueChange(event.target.value)}
      leading={<Search />}
      trailing={
        value ? (
          <button
            type="button"
            aria-label={clearLabel}
            onClick={() => onValueChange("")}
            className="inline-flex size-6 items-center justify-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X />
          </button>
        ) : undefined
      }
      className={cn(
        "[&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden",
        className,
      )}
      {...props}
    />
  );
}
