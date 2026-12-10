import { CalendarDays } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";
import { Input } from "./input";

/**
 * The one date input (filters, forms). Native `type="date"` keeps the picker, keyboard entry and
 * validation, but an empty one shows the browser's raw `mm/dd/yyyy`; here an empty field shows a
 * readable placeholder instead and every field gets the same calendar icon and v3 field style.
 * Value is `yyyy-mm-dd`, as for a native date input.
 */
export function DateField({
  placeholder = "Any date",
  className,
  wrapperClassName,
  value,
  ...props
}: Omit<ComponentProps<typeof Input>, "type" | "leading" | "trailing"> & {
  placeholder?: string;
}) {
  const empty = value === undefined || value === "";
  return (
    <span className={cn("relative block w-full", wrapperClassName)}>
      <Input
        type="date"
        value={value}
        className={cn(
          "peer",
          // Hide the native segments while empty; the picker icon stays as the click target.
          "[&::-webkit-calendar-picker-indicator]:opacity-0 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-y-0 [&::-webkit-calendar-picker-indicator]:right-0 [&::-webkit-calendar-picker-indicator]:w-10 [&::-webkit-calendar-picker-indicator]:cursor-pointer pr-10",
          empty &&
            "[&::-webkit-datetime-edit]:opacity-0 focus:[&::-webkit-datetime-edit]:opacity-100",
          className,
        )}
        {...props}
      />
      {empty && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-muted-foreground peer-focus:hidden"
        >
          {placeholder}
        </span>
      )}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-muted-foreground [&_svg]:size-4"
      >
        <CalendarDays />
      </span>
    </span>
  );
}
