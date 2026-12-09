/** Shared look of menus, dropdowns and popovers (DESIGN.md §4.1 "Menus, dropdowns and popovers"). */
export const menuPanel =
  "z-50 min-w-[200px] max-w-[min(90vw,20rem)] rounded-md border border-border bg-popover p-1 text-card-foreground [box-shadow:var(--elevation-1)]";

export const menuItem =
  "flex h-9 w-full cursor-pointer items-center gap-2 rounded-sm px-2.5 text-left text-sm text-foreground outline-none " +
  "transition-colors duration-[120ms] hover:bg-muted focus:bg-muted data-[highlighted]:bg-muted pointer-coarse:h-11 " +
  "[&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground " +
  "aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-disabled:hover:bg-transparent";

export const menuItemDestructive = "text-destructive [&_svg]:text-destructive";

export const menuLabel = "px-2.5 py-1.5 text-caption text-muted-foreground";

export const menuDivider = "-mx-1 my-1 h-px bg-border";
