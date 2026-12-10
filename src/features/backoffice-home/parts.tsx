import type { UseQueryResult } from "@tanstack/react-query";
import { RotateCcw } from "lucide-react";
import type { ReactNode } from "react";
import { Link, type To } from "react-router-dom";
import { Illustration } from "../../components/brand/Illustration";
import type { IllustrationName } from "../../components/brand/illustrations";
import { StatCard } from "../../components/shared";
import { Button } from "../../components/ui/button";
import { Card, CardHeader, CardTitle } from "../../components/ui/card";

/** One big number. Loading and error stay inside the card so the grid does not jump. */
export function Metric<T>({
  label,
  query,
  value,
  detail,
  to,
}: {
  label: string;
  query: UseQueryResult<T>;
  value: (data: T) => ReactNode;
  detail?: (data: T) => string | undefined;
  to?: To;
}) {
  if (query.isLoading)
    return (
      <div
        role="status"
        aria-label={`Loading ${label}`}
        className="skeleton h-[7.5rem] rounded-lg"
      />
    );
  if (query.isError || query.data === undefined)
    return (
      <div
        role="alert"
        className="rounded-lg border border-border bg-card p-5 text-sm"
      >
        <p className="text-muted-foreground">{label}</p>
        <p className="mt-2">Could not load.</p>
        <Button
          size="sm"
          variant="secondary"
          className="mt-2"
          onClick={() => void query.refetch()}
        >
          <RotateCcw size={14} aria-hidden="true" /> Retry
        </Button>
      </div>
    );
  return (
    <StatCard
      label={label}
      value={value(query.data)}
      detail={detail?.(query.data)}
      to={to}
    />
  );
}

/** A list card with its own loading, empty and error states and a link to the full screen. */
export function Panel<T>({
  title,
  to,
  linkLabel = "View all",
  query,
  isEmpty,
  emptyTitle,
  emptyIllustration = "empty-queue",
  children,
}: {
  title: string;
  to?: To;
  linkLabel?: string;
  query: UseQueryResult<T>;
  isEmpty: (data: T) => boolean;
  emptyTitle: string;
  emptyIllustration?: IllustrationName;
  children: (data: T) => ReactNode;
}) {
  return (
    <Card className="p-5">
      <CardHeader className="mb-3 flex items-center justify-between gap-3">
        <CardTitle className="text-base">{title}</CardTitle>
        {to && (
          <Link
            to={to}
            className="text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            {linkLabel}
          </Link>
        )}
      </CardHeader>
      {query.isLoading ? (
        <div
          role="status"
          aria-label={`Loading ${title}`}
          className="skeleton h-32 rounded-md"
        />
      ) : query.isError || query.data === undefined ? (
        <div role="alert" className="text-sm">
          <p>Could not load {title.toLowerCase()}.</p>
          <Button
            size="sm"
            variant="secondary"
            className="mt-2"
            onClick={() => void query.refetch()}
          >
            <RotateCcw size={14} aria-hidden="true" /> Retry
          </Button>
        </div>
      ) : isEmpty(query.data) ? (
        <div className="flex flex-col items-center py-4 text-center">
          <Illustration name={emptyIllustration} size="sm" className="mb-2" />
          <p className="text-sm text-muted-foreground">{emptyTitle}</p>
        </div>
      ) : (
        <ul className="divide-y divide-border">{children(query.data)}</ul>
      )}
    </Card>
  );
}

/** One row of a Panel list; the whole row is the link. */
export function Row({
  to,
  title,
  meta,
  end,
}: {
  to: To;
  title: ReactNode;
  meta?: ReactNode;
  end?: ReactNode;
}) {
  return (
    <li>
      <Link
        to={to}
        className="-mx-2 flex min-h-11 items-center justify-between gap-3 rounded-md px-2 py-2 hover:bg-muted"
      >
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium">{title}</span>
          {meta && (
            <span className="block truncate text-xs text-muted-foreground">
              {meta}
            </span>
          )}
        </span>
        {end && <span className="shrink-0 text-sm tabular-nums">{end}</span>}
      </Link>
    </li>
  );
}

export const MetricGrid = ({ children }: { children: ReactNode }) => (
  <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
    {children}
  </div>
);

export const PanelGrid = ({ children }: { children: ReactNode }) => (
  <div className="grid gap-4 lg:grid-cols-2">{children}</div>
);
