/** One field style for Input, Select, Textarea, SearchInput (DESIGN.md §4.1). */
export const fieldBase =
  "w-full rounded-md border border-field-border bg-field px-3 text-base text-foreground [box-shadow:var(--shadow-xs)] " +
  "placeholder:text-muted-foreground " +
  "transition-[background-color,border-color,box-shadow] duration-[120ms] ease-[cubic-bezier(.2,0,0,1)] motion-reduce:transition-none " +
  "not-disabled:not-aria-invalid:[&:not(:is(input,textarea):read-only)]:hover:border-control-border-hover " +
  "focus-visible:outline-none focus-visible:border-ring focus-visible:[box-shadow:var(--shadow-xs),var(--focus-ring)] " +
  "aria-invalid:border-destructive aria-invalid:focus-visible:border-destructive aria-invalid:[box-shadow:var(--shadow-xs),var(--error-ring)] aria-invalid:focus-visible:[box-shadow:var(--shadow-xs),var(--error-ring)] " +
  "[&:is(input,textarea):read-only]:bg-muted [&:is(input,textarea):read-only]:shadow-none " +
  "disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none";

export type FieldSize = "md" | "lg";
export const fieldHeights: Record<FieldSize, string> = {
  md: "h-10",
  lg: "h-12",
};
