import * as Popover from "@radix-ui/react-popover";
import { useState, type ReactElement, type ReactNode } from "react";
import { cn } from "../lib/utils";
import { menuPanel } from "./menu-styles";
import { useThemeScope } from "./useThemeScope";

/**
 * A button that opens a small panel (TASK-037 U4): header menus, the theme chooser, the table
 * column picker. Closes on an outside click, on Esc (focus returns to the button) and when focus
 * moves to another control, e.g. a neighbouring menu. For row actions use `DropdownMenu`.
 */
export function PopoverPanel({
  trigger,
  label,
  children,
  align = "end",
  closeOnSelect = true,
  className,
}: {
  /** A `Button` / `IconButton` with its own accessible name. */
  trigger: ReactElement;
  /** Accessible name of the panel. */
  label: string;
  children: ReactNode;
  align?: "start" | "end";
  /** Close after a link or button inside is used. Turn off for panels of checkboxes. */
  closeOnSelect?: boolean;
  /** Width and padding of the panel. */
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const scopeRef = useThemeScope();
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>{trigger}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          ref={scopeRef}
          data-menu-panel
          aria-label={label}
          align={align}
          sideOffset={8}
          collisionPadding={8}
          // Radix skips links here, which would put focus on e.g. "Sign out" below them.
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (event.currentTarget as HTMLElement)
              .querySelector<HTMLElement>(
                "a[href], button:not(:disabled), input:not(:disabled)",
              )
              ?.focus();
          }}
          onClick={(event) => {
            if (closeOnSelect && (event.target as Element).closest("a, button"))
              setOpen(false);
          }}
          className={cn(
            menuPanel,
            "max-h-[var(--radix-popover-content-available-height)] overflow-y-auto",
            className,
          )}
        >
          {children}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
