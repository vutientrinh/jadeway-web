import type { ColumnDef } from "@tanstack/react-table";
import { useNavigate, useSearchParams } from "react-router-dom";
import { DataTable } from "../../../components/DataTable";
import {
  Money,
  PageHeader,
  RelativeTime,
  StatusBadge,
} from "../../../components/shared";
import { FilterPills } from "../../admin-marketplace/components";
import { useFinanceRefunds } from "../api";
import type { FinanceRefundRow } from "../types";

const FILTERS = [
  { value: "ALL", label: "All" },
  { value: "PENDING", label: "Pending" },
  { value: "REFUNDED", label: "Refunded" },
];

const columns: ColumnDef<FinanceRefundRow>[] = [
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
    id: "refundTo",
    header: "Refund to",
    accessorFn: (r) => r.refundTo,
    enableSorting: false,
    cell: ({ row }) =>
      row.original.refundTo === "WALLET" ? "Wallet" : "Original method",
  },
  {
    id: "status",
    header: "Status",
    accessorFn: (r) => r.status,
    enableSorting: false,
    cell: ({ row }) => (
      <StatusBadge
        status={row.original.status === "REFUNDED" ? "REFUNDED" : "PENDING"}
      />
    ),
  },
  {
    id: "amount",
    header: "Amount",
    accessorFn: (r) => r.amount,
    enableSorting: false,
    cell: ({ row }) => <Money amount={row.original.amount} />,
  },
  {
    id: "date",
    header: "Date",
    accessorFn: (r) => r.refundedAt ?? r.requestedAt,
    enableSorting: false,
    cell: ({ row }) => (
      <RelativeTime
        value={row.original.refundedAt ?? row.original.requestedAt}
      />
    ),
  },
];

/** Finance: refunds that came out of returns, with the ones still waiting for the payment port. */
export default function FinanceRefundsPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const status = params.get("status") ?? "ALL";
  const list = useFinanceRefunds({
    status: status === "ALL" ? undefined : status,
    q: params.get("q") || undefined,
    page: Number(params.get("page")) || 0,
    size: 20,
  });
  return (
    <>
      <PageHeader
        title="Refunds"
        description="Money returned to buyers after a return. Pending refunds failed to pay out and need a retry."
      />
      <section className="space-y-3 border-t border-border pt-4">
        <FilterPills
          label="Refund status"
          options={FILTERS}
          value={status}
          onChange={(value) => {
            const next = new URLSearchParams(params);
            next.set("status", value);
            next.delete("page");
            setParams(next);
          }}
        />
        <DataTable
          data={list.data?.content ?? []}
          columns={columns}
          total={list.data?.totalElements ?? 0}
          loading={list.isLoading}
          error={list.isError}
          onRetry={() => void list.refetch()}
          getRowId={(r) => r.id}
          onRowClick={(r) => navigate(`/admin/finance/refunds/${r.id}`)}
        />
      </section>
    </>
  );
}
