import { humanLabel } from "../lib/labels";
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
  type VisibilityState,
} from "@tanstack/react-table";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Stagger, StaggerItem } from "./motion/Stagger";
import { Button } from "./ui/button";
import { Checkbox } from "./ui/checkbox";
import { SearchInput } from "./ui/search-input";
import { menuDivider } from "./menu-styles";
import { Pager } from "./Pager";
import { PopoverPanel } from "./PopoverPanel";
import { EmptyState, ErrorState } from "./shared";
import { TableSkeleton } from "./TableSkeleton";
/** Column chooser label: `meta.label`, else a string header, else the humanised id. */
function columnLabel(column: {
  id: string;
  columnDef: { header?: unknown; meta?: unknown };
}): string {
  const meta = column.columnDef.meta as { label?: string } | undefined;
  if (meta?.label) return meta.label;
  if (typeof column.columnDef.header === "string")
    return column.columnDef.header;
  return humanLabel(column.id);
}
const NUMERIC_IDS = ["amount", "orderAmount", "unitPrice"];
/** Numeric columns (right-aligned in header and cells): `meta: { numeric: true }` or a known id. */
function isNumeric(column: {
  id: string;
  columnDef: { meta?: unknown };
}): boolean {
  const meta = column.columnDef.meta as { numeric?: boolean } | undefined;
  return meta?.numeric ?? NUMERIC_IDS.includes(column.id);
}

export function DataTable<T>({
  data,
  columns,
  total,
  loading,
  error,
  onRetry,
  onRowClick,
  rowHref,
  searchable = true,
  selectedId,
  getRowId,
}: {
  data: T[];
  columns: ColumnDef<T>[];
  total: number;
  loading?: boolean;
  error?: boolean;
  onRetry: () => void;
  /** Whole-row click (also Enter / Space on the focused row). Clicks on links, buttons and inputs inside the row are ignored. */
  onRowClick?: (row: T) => void;
  /** Whole-row link: same as `onRowClick` but navigates to the returned path. */
  rowHref?: (row: T) => string;
  searchable?: boolean;
  selectedId?: string;
  getRowId?: (row: T) => string;
}) {
  "use no memo";
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const openRow = onRowClick
    ? (row: T) => onRowClick(row)
    : rowHref
      ? (row: T) => void navigate(rowHref(row))
      : undefined;
  const page = Math.max(0, Number.parseInt(params.get("page") ?? "0", 10) || 0),
    size = 20;
  const sort = params.get("sort")?.split(",");
  const sorting: SortingState = sort?.[0]
    ? [{ id: sort[0], desc: sort[1] === "desc" }]
    : [];
  const hidden = (params.get("hidden") ?? "").split(",").filter(Boolean);
  const visibility: VisibilityState = Object.fromEntries(
    hidden.map((id) => [id, false]),
  );
  const update = (key: string, value: string) => {
    const p = new URLSearchParams(params);
    if (value) p.set(key, value);
    else p.delete(key);
    if (key !== "page") p.delete("page");
    setParams(p);
  };
  // TanStack Table deliberately returns mutable callback-based table objects.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
    manualSorting: true,
    manualPagination: true,
    pageCount: Math.ceil(total / size),
    state: {
      sorting,
      columnVisibility: visibility,
      pagination: { pageIndex: page, pageSize: size },
    },
    onSortingChange: (updater) => {
      const next = typeof updater === "function" ? updater(sorting) : updater;
      update(
        "sort",
        next[0] ? `${next[0].id},${next[0].desc ? "desc" : "asc"}` : "",
      );
    },
    onColumnVisibilityChange: (updater) => {
      const next =
        typeof updater === "function" ? updater(visibility) : updater;
      update(
        "hidden",
        Object.entries(next)
          .filter(([, v]) => !v)
          .map(([k]) => k)
          .join(","),
      );
    },
  });
  const leafColumns = table.getAllLeafColumns().filter((c) => c.getCanHide());
  const visibleCount = leafColumns.filter((c) => c.getIsVisible()).length;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 py-2">
        {searchable && (
          <SearchInput
            aria-label="Search"
            placeholder="Search"
            value={params.get("q") ?? ""}
            onValueChange={(value) => update("q", value)}
            wrapperClassName="w-64 max-w-full"
          />
        )}
        <PopoverPanel
          label="Columns"
          align="start"
          closeOnSelect={false}
          trigger={
            <Button
              variant="secondary"
              className="group"
              trailingIcon={
                <ChevronDown
                  size={16}
                  aria-hidden="true"
                  className="text-muted-foreground transition-transform duration-[120ms] group-data-[state=open]:rotate-180"
                />
              }
            >
              Columns
              {hidden.length > 0 && (
                <span className="rounded-full bg-primary-soft px-1.5 text-xs tabular-nums text-primary">
                  {visibleCount}/{leafColumns.length}
                </span>
              )}
            </Button>
          }
        >
          {leafColumns.map((c) => (
            <Checkbox
              key={c.id}
              className="flex min-h-9 w-full whitespace-nowrap rounded-sm px-2.5 hover:bg-muted pointer-coarse:min-h-11"
              label={columnLabel(c)}
              checked={c.getIsVisible()}
              onChange={c.getToggleVisibilityHandler()}
            />
          ))}
          <div role="separator" className={menuDivider} />
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-start px-2.5"
            disabled={hidden.length === 0}
            onClick={() => table.resetColumnVisibility()}
          >
            Show all
          </Button>
        </PopoverPanel>
        {Array.from(params.entries())
          .filter(
            ([k]) => !["q", "page", "sort", "hidden", "selected"].includes(k),
          )
          .map(([k, v]) => (
            <Button
              key={k}
              variant="soft"
              size="sm"
              className="rounded-full"
              aria-label={`Remove filter ${k}: ${humanLabel(v)}`}
              onClick={() => update(k, "")}
            >
              {k}: {humanLabel(v)} ×
            </Button>
          ))}
      </div>
      {error ? (
        <ErrorState retry={onRetry} />
      ) : loading ? (
        <TableSkeleton columns={columns.length || 4} />
      ) : data.length === 0 ? (
        <EmptyState
          title="No results"
          description="Try another search or filter."
          illustration="empty-queue"
        />
      ) : (
        <div className="border-y border-border">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 z-[1] bg-muted text-muted-foreground shadow-[0_1px_0_var(--border)]">
              {table.getHeaderGroups().map((g) => (
                <tr key={g.id} className="flex flex-wrap sm:table-row">
                  {g.headers.map((h) => (
                    <th
                      key={h.id}
                      scope="col"
                      className={`p-3 ${isNumeric(h.column) ? "text-right" : ""}`}
                    >
                      <button
                        onClick={h.column.getToggleSortingHandler()}
                        className={
                          isNumeric(h.column) ? "w-full text-right" : ""
                        }
                      >
                        {flexRender(h.column.columnDef.header, h.getContext())}
                        {h.column.getIsSorted() === "asc"
                          ? " ↑"
                          : h.column.getIsSorted() === "desc"
                            ? " ↓"
                            : ""}
                      </button>
                    </th>
                  ))}
                  {openRow && (
                    <th scope="col" className="hidden w-10 sm:table-cell">
                      <span className="sr-only">Open</span>
                    </th>
                  )}
                </tr>
              ))}
            </thead>
            <Stagger as="tbody" once={location.pathname}>
              {table.getRowModel().rows.map((row, index) => (
                <StaggerItem
                  as="tr"
                  index={index}
                  key={row.id}
                  onClick={(event) => {
                    if (
                      openRow &&
                      !(event.target as HTMLElement).closest(
                        "a,button,input,select,textarea,label,[role=menuitem]",
                      )
                    )
                      openRow(row.original);
                  }}
                  tabIndex={openRow ? 0 : undefined}
                  onKeyDown={(event) => {
                    if (
                      openRow &&
                      event.target === event.currentTarget &&
                      (event.key === "Enter" || event.key === " ")
                    ) {
                      event.preventDefault();
                      openRow(row.original);
                    }
                  }}
                  className={`block border-t border-border transition-colors duration-[120ms] hover:bg-muted/60 focus-visible:outline-none focus-visible:[box-shadow:inset_0_0_0_1px_var(--ring),inset_0_0_4px_color-mix(in_oklch,var(--ring)_35%,transparent)] sm:table-row ${openRow ? "cursor-pointer" : ""} ${getRowId && getRowId(row.original) === selectedId ? "bg-muted" : ""}`}
                >
                  {row.getVisibleCells().map((c) => (
                    <td
                      key={c.id}
                      className={`flex justify-between gap-4 p-3 sm:table-cell ${isNumeric(c.column) ? "text-right tabular-nums" : ""}`}
                    >
                      <span className="font-medium sm:hidden">
                        {columnLabel(c.column)}
                      </span>
                      <div className="min-w-0">
                        {flexRender(c.column.columnDef.cell, c.getContext())}
                      </div>
                    </td>
                  ))}
                  {openRow && (
                    <td
                      aria-hidden="true"
                      className="hidden w-10 pr-3 text-muted-foreground sm:table-cell"
                    >
                      <ChevronRight size={16} />
                    </td>
                  )}
                </StaggerItem>
              ))}
            </Stagger>
          </table>
        </div>
      )}
      {total > 0 && (
        <p className="text-sm text-muted-foreground">
          {total} {total === 1 ? "result" : "results"}
        </p>
      )}
      <Pager
        className="!mt-2"
        page={page}
        totalPages={Math.ceil(total / size)}
        onPage={(n) => update("page", String(n))}
      />
    </div>
  );
}
