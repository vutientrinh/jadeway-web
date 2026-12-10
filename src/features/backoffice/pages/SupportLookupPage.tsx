import type { ColumnDef } from "@tanstack/react-table";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { DataTable } from "../../../components/DataTable";
import {
  EmptyState,
  Money,
  PageHeader,
  StatusBadge,
} from "../../../components/shared";
import { SearchInput } from "../../../components/ui/search-input";
import {
  useAdminCustomers,
  useMarketplaceOrders,
} from "../../admin-marketplace/api";

interface LookupRow {
  key: string;
  kind: "Customer" | "Order";
  href: string;
  title: string;
  detail: string;
  status: string;
  amount: string;
}

const columns: ColumnDef<LookupRow>[] = [
  {
    id: "kind",
    header: "Type",
    accessorFn: (r) => r.kind,
    enableSorting: false,
  },
  {
    id: "title",
    header: "Match",
    accessorFn: (r) => r.title,
    enableSorting: false,
    cell: ({ row }) => (
      <span
        className={`font-medium text-primary ${row.original.kind === "Order" ? "font-mono" : ""}`}
      >
        {row.original.title}
      </span>
    ),
  },
  {
    id: "detail",
    header: "Details",
    accessorFn: (r) => r.detail,
    enableSorting: false,
  },
  {
    id: "status",
    header: "Status",
    accessorFn: (r) => r.status,
    enableSorting: false,
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  },
  {
    id: "amount",
    header: "Wallet / total",
    accessorFn: (r) => r.amount,
    enableSorting: false,
    meta: { numeric: true },
    cell: ({ row }) => <Money amount={row.original.amount} />,
  },
];

/** Support lookup: one search over customers (name, phone) and seller orders (number, buyer). */
export default function SupportLookupPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const term = q.trim();
  const active = term.length >= 2;
  const customers = useAdminCustomers({ q: term, size: 10 }, active);
  const orders = useMarketplaceOrders({ q: term, size: 10 }, active);
  const rows: LookupRow[] = active
    ? [
        ...(customers.data?.content ?? []).map((c): LookupRow => ({
          key: `c-${c.id}`,
          kind: "Customer",
          href: `/admin/marketplace/customers/${c.id}`,
          title: c.fullName,
          detail: `${c.phone} · KYC tier ${c.kycTier} · ${c.ordersCount} orders`,
          status: c.status,
          amount: c.walletBalance,
        })),
        ...(orders.data?.content ?? []).map((o): LookupRow => ({
          key: `o-${o.id}`,
          kind: "Order",
          href: `/admin/marketplace/orders/${o.id}`,
          title: o.orderNumber,
          detail: `${o.customer.name} · ${o.seller.name}`,
          status: o.status,
          amount: o.total,
        })),
      ]
    : [];
  const loading = active && (customers.isLoading || orders.isLoading);
  const error = active && (customers.isError || orders.isError);
  const setQuery = (value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set("q", value);
    else next.delete("q");
    next.delete("page");
    setParams(next, { replace: true });
  };
  return (
    <>
      <PageHeader
        title="Lookup"
        description="Find a customer by name or phone, or an order by its number or buyer."
      />
      <section className="space-y-4 border-t border-border pt-4">
        <SearchInput
          aria-label="Search customers and orders"
          placeholder="Name, phone or order number"
          value={q}
          onValueChange={setQuery}
          wrapperClassName="w-full max-w-md"
          autoFocus
        />
        {!active ? (
          <EmptyState
            illustration="empty-queue"
            title="Start typing to search"
            description="Enter at least 2 characters. Results show customers and orders together."
          />
        ) : (
          <DataTable
            data={rows}
            columns={columns}
            total={rows.length}
            loading={loading}
            error={error}
            onRetry={() => {
              void customers.refetch();
              void orders.refetch();
            }}
            getRowId={(r) => r.key}
            searchable={false}
            onRowClick={(r) => navigate(r.href)}
          />
        )}
        {active && !loading && !error && (
          <p className="text-sm text-muted-foreground">
            Showing up to 10 customers and 10 orders. Need more?{" "}
            <Link
              className="text-primary hover:underline"
              to={`/admin/marketplace/customers?q=${encodeURIComponent(term)}`}
            >
              All customers
            </Link>{" "}
            ·{" "}
            <Link
              className="text-primary hover:underline"
              to={`/admin/marketplace/orders?q=${encodeURIComponent(term)}`}
            >
              All orders
            </Link>
          </p>
        )}
      </section>
    </>
  );
}
