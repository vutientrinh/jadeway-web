import { Button } from "./ui/button";
import { ChevronLeft, ChevronRight } from "lucide-react";

/** Previous / next pager. `page` is 0-based (as the API), shown 1-based. Hidden when there is one page. */
export function Pager({
  page,
  totalPages,
  onPage,
  className = "",
}: {
  page: number;
  totalPages: number;
  onPage: (page: number) => void;
  className?: string;
}) {
  if (totalPages <= 1) return null;
  return (
    <nav
      aria-label="Pagination"
      className={`mt-6 flex items-center justify-center gap-3 ${className}`.trim()}
    >
      <Button
        variant="secondary"
        disabled={page <= 0}
        onClick={() => onPage(page - 1)}
      >
        <ChevronLeft size={16} aria-hidden="true" />
        Previous
      </Button>
      <span className="text-sm tabular-nums text-muted-foreground">
        Page {page + 1} of {totalPages}
      </span>
      <Button
        variant="secondary"
        disabled={page >= totalPages - 1}
        onClick={() => onPage(page + 1)}
      >
        Next
        <ChevronRight size={16} aria-hidden="true" />
      </Button>
    </nav>
  );
}
