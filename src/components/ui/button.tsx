import { Slot } from "@radix-ui/react-slot";
import {
  useLayoutEffect,
  useRef,
  type ComponentProps,
  type ReactNode,
} from "react";
import { cn } from "../../lib/utils";
import {
  buttonBase,
  buttonSizes,
  buttonVariants,
  iconButtonSizes,
  type ButtonSize,
  type ButtonVariant,
} from "./button-styles";
import { Spinner } from "./spinner";

type ButtonProps = ComponentProps<"button"> & {
  asChild?: boolean;
  variant?: ButtonVariant;
  /** `default` is `md` (kept for existing callers). */
  size?: ButtonSize;
  /** Shows a spinner in place of `leadingIcon` (or before the label), keeps the label and the width, sets `aria-busy`. */
  loading?: boolean;
  leadingIcon?: ReactNode;
  trailingIcon?: ReactNode;
};

/** The one button. See `components/ui/README.md` for which variant to use. */
export function Button({
  className,
  asChild = false,
  type,
  variant = "primary",
  size = "default",
  loading = false,
  leadingIcon,
  trailingIcon,
  children,
  onClick,
  style,
  ref,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  const inner = useRef<HTMLElement | null>(null);
  const restWidth = useRef(0);
  // Remember the resting width and hold it while loading, so the spinner does not resize the button.
  useLayoutEffect(() => {
    const node = inner.current;
    if (!node) return;
    if (loading) node.style.minWidth = `${restWidth.current}px`;
    else {
      node.style.minWidth = "";
      restWidth.current = node.offsetWidth;
    }
  });
  const resolved = size === "default" ? "md" : size;
  const setRefs = (node: HTMLElement | null) => {
    inner.current = node;
    if (typeof ref === "function") ref(node as HTMLButtonElement | null);
    else if (ref)
      (ref as { current: HTMLButtonElement | null }).current =
        node as HTMLButtonElement | null;
  };
  const lead = loading ? <Spinner /> : leadingIcon;
  return (
    <Comp
      ref={setRefs}
      className={cn(
        buttonBase,
        buttonVariants[variant],
        variant !== "link" && buttonSizes[resolved],
        variant === "link" && "h-auto text-sm",
        variant === "primary" && resolved === "lg" && "font-semibold",
        loading && "cursor-progress",
        className,
      )}
      style={style}
      type={asChild ? undefined : (type ?? "button")}
      aria-busy={loading || undefined}
      onClick={loading ? (event) => event.preventDefault() : onClick}
      {...props}
    >
      {asChild ? (
        children
      ) : (
        <>
          {lead}
          {children}
          {trailingIcon}
        </>
      )}
    </Comp>
  );
}

type IconButtonProps = Omit<ComponentProps<"button">, "aria-label"> & {
  "aria-label": string;
  variant?: "ghost" | "secondary" | "soft";
  size?: Exclude<ButtonSize, "default">;
  loading?: boolean;
};

/** Square icon-only button. `aria-label` is required. */
export function IconButton({
  className,
  variant = "ghost",
  size = "md",
  loading = false,
  type = "button",
  children,
  onClick,
  ...props
}: IconButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        buttonBase,
        buttonVariants[variant],
        iconButtonSizes[size],
        loading && "cursor-progress",
        className,
      )}
      aria-busy={loading || undefined}
      onClick={loading ? (event) => event.preventDefault() : onClick}
      {...props}
    >
      {loading ? <Spinner /> : children}
    </button>
  );
}
