import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../lib/utils";

/**
 * A narrow form with an info column beside it from 1024 px (stacked below under that).
 * The form column keeps a readable width; the aside never grows past 22 rem.
 */
export function WithAside({
  children,
  aside,
  className,
}: {
  children: ReactNode;
  aside: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "grid gap-8 lg:grid-cols-[minmax(0,36rem)_minmax(0,22rem)] lg:items-start xl:gap-12",
        className,
      )}
    >
      <div className="min-w-0">{children}</div>
      <aside className="min-w-0 space-y-4">{aside}</aside>
    </div>
  );
}

/** Icon-led help card: a title and either free content or a list of `InfoLine`s. */
export function InfoCard({
  title,
  children,
  className,
}: {
  title: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "rounded-lg border border-border bg-card p-4 sm:p-5",
        className,
      )}
    >
      <h2 className="text-base font-semibold">{title}</h2>
      <div className="mt-3 space-y-3 text-sm">{children}</div>
    </section>
  );
}

export function InfoLine({
  icon: Icon,
  children,
}: {
  icon: LucideIcon;
  children: ReactNode;
}) {
  return (
    <p className="flex items-start gap-3">
      <Icon
        size={18}
        aria-hidden="true"
        className="mt-0.5 shrink-0 text-primary"
      />
      <span className="min-w-0 text-muted-foreground">{children}</span>
    </p>
  );
}
