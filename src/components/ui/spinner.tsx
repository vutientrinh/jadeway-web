import { LoaderCircle } from "lucide-react";
import { cn } from "../../lib/utils";

/** Decorative spinner; pair it with `aria-busy` or a status text. */
export function Spinner({
  size = 16,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <LoaderCircle
      size={size}
      aria-hidden="true"
      className={cn("animate-spin motion-reduce:animate-none", className)}
    />
  );
}
