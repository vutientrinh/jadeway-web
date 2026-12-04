import type { ColumnDef } from "@tanstack/react-table";
import { useNavigate, useSearchParams } from "react-router-dom";
import { DataTable } from "../../../components/DataTable";
import { Money, PageHeader, RelativeTime } from "../../../components/shared";
import { useAdminReturns } from "../../commerce/api";
import type { AdminReturnSummary } from "../../commerce/types";
import { ReturnStatusBadge } from "../../storefront/components/ReturnParts";
import { REASON_LABEL } from "../../storefront/returns";
import { FilterPills } from "../components";

/** Default queue: returns waiting for support. `ALL` removes the filter. */
const RETURN_FILTERS = [
  { value: "DISPUTED", label: "Disputed" },
  { value: "REQUESTED", label: "Requested" },
  { value: "APPROVED", label: "Approved" },
  { value: "REJECTED", label: "Rejected" },
  { value: "REFUNDED", label: "Refunded" },
  { value: "CLOSED", label: "Closed" },
  { value: "CANCELLED", label: "Cancelled" },
  { value: "ALL", label: "All" },
];

const columns: ColumnDef<AdminReturnSummary>[] = [
  {
    id: "returnNumber",
    header: "Return",
    accessorFn: (r) => r.returnNumber,
    enableSorting: false,
    cell: ({ row }) => (
      <span className="font-mono font-medium text-primary">
        {row.original.returnNumber}
      </span>
    ),
  },
  {
    id: "order",
    header: "Order",
    accessorFn: (r) => r.orderNumber,
    enableSorting: false,
    cell: ({ row }) => (
      <span className="font-mono">{row.original.orderNumber}</span>
    ),
  },
  {
    id: "customer",
    header: "Customer",
    accessorFn: (r) => r.customer.name,
    enableSorting: false,
  },
  {
    id: "seller",
    header: "Seller",
    accessorFn: (r) => r.seller.name,
    enableSorting: false,
  },
  {
    id: "reason",
    header: "Reason",
    accessorFn: (r) => REASON_LABEL[r.reason],
    enableSorting: false,
  },
  {
    id: "status",
    header: "Status",
    accessorFn: (r) => r.status,
    enableSorting: false,
    cell: ({ row }) => <ReturnStatusBadge status={row.original.status} />,
  },
  {
    id: "amount",
    header: "Refund",
    accessorFn: (r) => r.refundAmount,
    enableSorting: false,
    cell: ({ row }) => <Money amount={row.original.refundAmount} />,
  },
  {
    id: "createdAt",
    header: "Requested",
    accessorFn: (r) => r.createdAt,
    enableSorting: false,
    cell: ({ row }) => <RelativeTime value={row.original.createdAt} />,
  },
];

/** A-16 Returns and disputes queue (default filter: Disputed). */
export default function ReturnsPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const status = params.get("status") ?? "DISPUTED";
  const list = useAdminReturns({
    status: status === "ALL" ? undefined : status,
    q: params.get("q") || undefined,
    page: Number(params.get("page")) || 0,
    size: 20,
  });
  const choose = (value: string) => {
    const next = new URLSearchParams(params);
    next.set("status", value);
    next.delete("page");
    setParams(next);
  };
  return (
    <>
      <PageHeader
        title="Returns and disputes"
        description="Buyer return requests across all shops. Support decides the disputed ones."
      />
      <section className="space-y-3 border-t border-border pt-4">
        <FilterPills
          label="Return status"
          options={RETURN_FILTERS}
          value={status}
          onChange={choose}
        />
        <DataTable
          data={list.data?.content ?? []}
          columns={columns}
          total={list.data?.totalElements ?? 0}
          loading={list.isLoading}
          error={list.isError}
          onRetry={() => void list.refetch()}
          getRowId={(r) => r.id}
          onRowClick={(r) => navigate(`/admin/marketplace/returns/${r.id}`)}
        />
      </section>
    </>
  );
}
