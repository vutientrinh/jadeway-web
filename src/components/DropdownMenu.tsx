import * as Popover from "@radix-ui/react-popover";
import { Check, MoreHorizontal, type LucideIcon } from "lucide-react";
import { Fragment, useRef, useState, type KeyboardEvent } from "react";
import { Link, type To } from "react-router-dom";
import { cn } from "../lib/utils";
import {
  menuDivider,
  menuItem,
  menuItemDestructive,
  menuLabel,
  menuPanel,
} from "./menu-styles";
import { IconButton } from "./ui/button";
import { useThemeScope } from "./useThemeScope";

export interface DropdownMenuItem {
  label: string;
  icon?: LucideIcon;
  /** Action items call this; link items may omit it. */
  onSelect?: () => void;
  /** Renders the item as a router link. */
  to?: To;
  /** A destructive item is shown last, after a divider (a divider is added automatically). */
  destructive?: boolean;
  disabled?: boolean;
  /** Group heading shown above this item. A divider is drawn before every group after the first. */
  group?: string;
  /** Single choice: `true` shows a trailing check (and `role="menuitemradio"`), `false` none. */
  checked?: boolean;
}

const ENABLED_ITEMS =
  '[role="menuitem"]:not([aria-disabled="true"]),[role="menuitemradio"]:not([aria-disabled="true"])';

/**
 * Row-action overflow menu (TASK-036 G2): one "more" button opening a `role="menu"` on a Radix
 * popover. Enter / Space / ArrowDown open on the first item, ArrowUp on the last; arrows wrap,
 * Home / End jump, Esc closes back to the button, Tab closes and moves on. 44 px targets.
 * Clicks do not reach a surrounding clickable row.
 */
export function DropdownMenu({
  label,
  items,
  align = "end",
  className,
}: {
  /** Accessible name of the button and menu, e.g. "More actions for Desk lamp". */
  label: string;
  items: DropdownMenuItem[];
  align?: "start" | "center" | "end";
  /** Extra classes for the trigger button. */
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const scopeRef = useThemeScope();
  const initialEdge = useRef<"first" | "last">("first");
  /** Set when we moved focus ourselves, so Radix must not move it again on close. */
  const focusHandled = useRef(false);

  if (items.length === 0) return null;

  const enabledItems = () =>
    Array.from(
      menuRef.current?.querySelectorAll<HTMLElement>(ENABLED_ITEMS) ?? [],
    );

  /**
   * Focus goes back to the button *before* the action runs, so a dialog opened by the action
   * returns focus to the button when it closes.
   */
  const closeToTrigger = () => {
    focusHandled.current = true;
    triggerRef.current?.focus();
    setOpen(false);
  };

  const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Tab") {
      // No preventDefault: the browser tabs on from the button.
      closeToTrigger();
      return;
    }
    const list = enabledItems();
    const index = list.indexOf(document.activeElement as HTMLElement);
    if (event.key === " " && index >= 0) {
      // Links do not activate on Space natively.
      event.preventDefault();
      list[index].click();
      return;
    }
    let next: number;
    if (event.key === "ArrowDown") next = index + 1;
    else if (event.key === "ArrowUp") next = index < 0 ? -1 : index - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = -1;
    else return;
    event.preventDefault();
    list.at(next % list.length)?.focus();
  };

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        if (next) focusHandled.current = false;
        setOpen(next);
      }}
    >
      <Popover.Trigger asChild>
        <IconButton
          ref={triggerRef}
          variant="secondary"
          aria-label={label}
          aria-haspopup="menu"
          onClick={(event) => {
            event.stopPropagation();
            initialEdge.current = "first";
          }}
          onKeyDown={(event) => {
            if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
            event.preventDefault();
            initialEdge.current = event.key === "ArrowDown" ? "first" : "last";
            focusHandled.current = false;
            setOpen(true);
          }}
          className={cn("pointer-coarse:size-11", className)}
        >
          <MoreHorizontal size={18} aria-hidden="true" />
        </IconButton>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          ref={(node) => {
            menuRef.current = node;
            scopeRef(node);
          }}
          data-menu-panel
          role="menu"
          aria-label={label}
          align={align}
          sideOffset={8}
          collisionPadding={8}
          onClick={(event) => event.stopPropagation()}
          onKeyDown={onMenuKeyDown}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            const list = enabledItems();
            list.at(initialEdge.current === "first" ? 0 : -1)?.focus();
          }}
          onCloseAutoFocus={(event) => {
            if (focusHandled.current) event.preventDefault();
          }}
          className={menuPanel}
        >
          {items.map((item, index) => {
            const Icon = item.icon;
            const previous = items[index - 1];
            const startsGroup =
              item.group !== undefined && item.group !== previous?.group;
            const divider =
              index > 0 &&
              (startsGroup || (item.destructive && !previous?.destructive));
            const itemClass = cn(
              menuItem,
              item.destructive && menuItemDestructive,
            );
            const content = (
              <>
                {Icon && <Icon size={16} aria-hidden="true" />}
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                {item.checked && (
                  <Check
                    size={16}
                    aria-hidden="true"
                    className="!text-foreground"
                  />
                )}
              </>
            );
            const role =
              item.checked === undefined ? "menuitem" : "menuitemradio";
            const lead = (
              <>
                {divider && <div role="separator" className={menuDivider} />}
                {startsGroup && item.group && (
                  <div role="presentation" className={menuLabel}>
                    {item.group}
                  </div>
                )}
              </>
            );
            const select = () => {
              closeToTrigger();
              item.onSelect?.();
            };
            const node =
              item.to !== undefined && !item.disabled ? (
                <Link
                  to={item.to}
                  role={role}
                  aria-checked={item.checked}
                  tabIndex={-1}
                  onClick={select}
                  className={itemClass}
                >
                  {content}
                </Link>
              ) : (
                <button
                  type="button"
                  role={role}
                  aria-checked={item.checked}
                  tabIndex={-1}
                  aria-disabled={item.disabled || undefined}
                  onClick={item.disabled ? undefined : select}
                  className={itemClass}
                >
                  {content}
                </button>
              );
            return (
              <Fragment key={item.label}>
                {lead}
                {node}
              </Fragment>
            );
          })}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
