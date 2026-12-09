/** Shared class maps for `Button` / `IconButton` (DESIGN.md §4.1). Kept out of the component files so they only export components. */
export type ButtonVariant =
  "primary" | "secondary" | "soft" | "ghost" | "destructive" | "link";
export type ButtonSize = "default" | "sm" | "md" | "lg";

export const buttonBase =
  "relative inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap rounded-md font-medium " +
  "transition-[background-color,border-color,box-shadow,transform] duration-[120ms] ease-[cubic-bezier(.2,0,0,1)] motion-reduce:transition-none " +
  "disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 " +
  "focus-visible:outline-none focus-visible:[box-shadow:var(--focus-ring)] [&_svg]:shrink-0";

export const buttonVariants: Record<ButtonVariant, string> = {
  primary:
    "bg-primary text-primary-foreground [box-shadow:inset_0_1px_0_rgb(255_255_255/.12),var(--shadow-xs)] focus-visible:[box-shadow:inset_0_1px_0_rgb(255_255_255/.12),var(--focus-ring)] " +
    "not-disabled:not-aria-disabled:hover:bg-primary-hover " +
    "not-disabled:not-aria-disabled:active:translate-y-px not-disabled:not-aria-disabled:active:bg-primary-active not-disabled:not-aria-disabled:active:shadow-none",
  secondary:
    "border border-control-border bg-field text-foreground [box-shadow:var(--shadow-xs)] focus-visible:border-ring " +
    "not-disabled:not-aria-disabled:hover:border-control-border-hover not-disabled:not-aria-disabled:hover:bg-muted " +
    "data-[state=open]:border-control-border-hover data-[state=open]:bg-muted " +
    "not-disabled:not-aria-disabled:active:translate-y-px not-disabled:not-aria-disabled:active:bg-muted not-disabled:not-aria-disabled:active:shadow-none",
  soft:
    "bg-primary-soft text-primary " +
    "not-disabled:not-aria-disabled:hover:bg-[color-mix(in_oklch,var(--primary)_16%,var(--field))] " +
    "not-disabled:not-aria-disabled:active:bg-[color-mix(in_oklch,var(--primary)_22%,var(--field))] not-disabled:not-aria-disabled:active:translate-y-px",
  ghost:
    "bg-transparent text-foreground " +
    "data-[state=open]:bg-muted not-disabled:not-aria-disabled:hover:bg-muted " +
    "not-disabled:not-aria-disabled:active:bg-[color-mix(in_oklch,var(--primary)_8%,transparent)]",
  destructive:
    "bg-destructive text-background " +
    "not-disabled:not-aria-disabled:hover:bg-[color-mix(in_srgb,var(--destructive),var(--foreground)_12%)] " +
    "not-disabled:not-aria-disabled:active:translate-y-px",
  link: "rounded-sm bg-transparent px-0 text-primary not-disabled:not-aria-disabled:hover:underline",
};

export const buttonSizes: Record<Exclude<ButtonSize, "default">, string> = {
  sm: "h-8 px-3 text-sm",
  md: "h-10 px-4 text-sm",
  lg: "h-12 px-5 text-base",
};

export const iconButtonSizes: Record<Exclude<ButtonSize, "default">, string> = {
  sm: "size-8",
  md: "size-10",
  lg: "size-12",
};
