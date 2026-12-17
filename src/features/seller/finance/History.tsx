import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { TableSkeleton } from "@/components/TableSkeleton";
import { ErrorState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import type { PageResponse } from "../../commerce/types";
export function History<T extends { id: string }>({
  query,
  pageKey,
  empty,
  children,
}: {
  query: UseQueryResult<PageResponse<T>>;
  pageKey: string;
  empty: ReactNode;
  children: (row: T) => ReactNode;
}) {
  const [params, set] = useSearchParams();
  if (query.isError) return <ErrorState retry={() => void query.refetch()} />;
  if (!query.data)
    return <TableSkeleton columns={3} rows={2} label="Loading history" />;
  const { content, page, totalPages } = query.data;
  function go(n: number) {
    const next = new URLSearchParams(params);
    next.set(pageKey, String(n));
    set(next);
  }
  return (
    <>
      {content.length ? (
        <ul className="divide-y divide-border border-y border-border">
          {content.map((row) => (
            <li key={row.id} className="py-4">
              {children(row)}
            </li>
          ))}
        </ul>
      ) : (
        <div className="border-y border-border py-5 text-sm text-muted-foreground">
          {empty}
        </div>
      )}
      {(totalPages > 1 || page > 0) && (
        <div className="flex items-center justify-end gap-3 text-sm">
          <Button
            variant="secondary"
            disabled={!page}
            onClick={() => go(page - 1)}
          >
            Previous
          </Button>
          Page {page + 1}
          <Button
            variant="secondary"
            disabled={page + 1 >= totalPages}
            onClick={() => go(page + 1)}
          >
            Next
          </Button>
        </div>
      )}
    </>
  );
}
