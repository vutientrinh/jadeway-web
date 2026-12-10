import type { ColumnDef } from "@tanstack/react-table";
import { useNavigate, useSearchParams } from "react-router-dom";
import { DataTable } from "../../../components/DataTable";
import {
  Money,
  PageHeader,
  PaymentMethod,
  RelativeTime,
  StatusBadge,
} from "../../../components/shared";
import { FilterPills } from "../../admin-marketplace/components";
import { useFinancePayments } from "../api";
import type { FinancePaymentRow } from "../types";

const STATUS_FILTERS = [
  { value: "PROBLEM", label: "Failed or expired" },
  { value: "FAILED", label: "Failed" },
  { value: "EXPIRED", label: "Expired" },
  { value: "CANCELLED", label: "Cancelled" },
];
const METHOD_FILTERS = [
  { value: "ALL", label: "Any method" },
  { value: "WALLET", label: "Wallet" },
  { value: "VIETQR", label: "VietQR" },
];

const columns: ColumnDef<FinancePaymentRow>[] = [
  {
    id: "order",
    header: "Order",
    accessorFn: (r) => r.orderNumber,
    enableSorting: false,
    cell: ({ row }) => (
      <span className="font-mono font-medium text-primary">
        {row.original.orderNumber}
      </span>
    ),
  },
  {
    id: "customer",
    header: "Customer",
    accessorFn: (r) => r.customer.name,
    enableSorting: false,
  },
  {
    id: "method",
    header: "Method",
    accessorFn: (r) => r.method,
    enableSorting: false,
    cell: ({ row }) => <PaymentMethod method={row.original.method} />,
  },
  {
    id: "status",
    header: "Status",
    accessorFn: (r) => r.status,
    enableSorting: false,
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  },
  {
    id: "reason",
    header: "Reason",
    accessorFn: (r) => r.failureReason ?? "",
    enableSorting: false,
    cell: ({ row }) =>
      row.original.failureReason ?? (
        <span className="text-muted-foreground">—</span>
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
    id: "createdAt",
    header: "Created",
    accessorFn: (r) => r.createdAt,
    enableSorting: false,
    cell: ({ row }) => <RelativeTime value={row.original.createdAt} />,
  },
];

/** Finance: payment intents that did not go through. */
export default function FinancePaymentsPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const status = params.get("status") ?? "PROBLEM";
  const method = params.get("method") ?? "ALL";
  const list = useFinancePayments({
    status,
    method: method === "ALL" ? undefined : method,
    q: params.get("q") || undefined,
    page: Number(params.get("page")) || 0,
    size: 20,
  });
  const choose = (key: string) => (value: string) => {
    const next = new URLSearchParams(params);
    next.set(key, value);
    next.delete("page");
    setParams(next);
  };
  return (
    <>
      <PageHeader
        title="Failed and expired payments"
        description="Payment attempts that did not succeed, with the reason and the order they belong to."
      />
      <section className="space-y-3 border-t border-border pt-4">
        <FilterPills
          label="Payment status"
          options={STATUS_FILTERS}
          value={status}
          onChange={choose("status")}
        />
        <FilterPills
          label="Payment method"
          options={METHOD_FILTERS}
          value={method}
          onChange={choose("method")}
        />
        <DataTable
          data={list.data?.content ?? []}
          columns={columns}
          total={list.data?.totalElements ?? 0}
          loading={list.isLoading}
          error={list.isError}
          onRetry={() => void list.refetch()}
          getRowId={(r) => r.id}
          onRowClick={(r) => navigate(`/admin/finance/payments/${r.id}`)}
        />
      </section>
    </>
  );
}
