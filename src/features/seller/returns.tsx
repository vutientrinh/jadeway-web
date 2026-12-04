import type { ColumnDef } from "@tanstack/react-table";
import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { DataTable } from "../../components/DataTable";
import { PageHeader } from "../../components/layout/Page";
import { ProductThumb } from "../../components/ProductThumb";
import { QueueTabs } from "../../components/QueueTabs";
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  MoneyText,
  RelativeTime,
  StatusBadge,
} from "../../components/shared";
import { TableSkeleton } from "../../components/TableSkeleton";
import { Button } from "../../components/ui/button";
import { Card } from "../../components/ui/card";
import {
  useSellerReturn,
  useSellerReturnAction,
  useSellerReturns,
} from "../commerce/api";
import type {
  ReturnReason,
  ReturnStatus,
  SellerReturnDetail,
  SellerReturnSummary,
  SellerReturnTab,
} from "../commerce/types";
import { Deadline, ErrorText } from "./common";
import { COUNT_PAGE_SIZE, countsIfComplete } from "./seller-utils";

const TABS: [SellerReturnTab, string, ReturnStatus[]][] = [
  ["TO_DECIDE", "To decide", ["REQUESTED"]],
  ["WAITING_GOODS", "Waiting for goods", ["APPROVED"]],
  ["DISPUTED", "Disputed", ["DISPUTED"]],
  ["DONE", "Done", ["REFUNDED", "CLOSED", "CANCELLED", "REJECTED"]],
];

const REASON_LABEL: Record<ReturnReason, string> = {
  DAMAGED: "Item arrived damaged",
  WRONG_ITEM: "Wrong item",
  NOT_AS_DESCRIBED: "Not as described",
  CHANGED_MIND: "Changed mind",
  OTHER: "Other",
};

const columns: ColumnDef<SellerReturnSummary>[] = [
  {
    id: "Return",
    header: "Return",
    enableSorting: false,
    enableHiding: false,
    cell: ({ row: { original: r } }) => (
      <Link
        className="inline-flex min-h-11 items-center whitespace-nowrap font-mono text-caption text-primary underline"
        to={`/seller/returns/${r.id}`}
      >
        {r.returnNumber}
      </Link>
    ),
  },
  {
    id: "Order",
    header: "Order",
    enableSorting: false,
    cell: ({ row }) => (
      <span className="font-mono text-caption">{row.original.orderNumber}</span>
    ),
  },
  {
    id: "Reason",
    header: "Reason",
    enableSorting: false,
    cell: ({ row }) => REASON_LABEL[row.original.reason],
  },
  {
    id: "Requested",
    header: "Requested",
    enableSorting: false,
    cell: ({ row }) => <RelativeTime value={row.original.createdAt} />,
  },
  {
    id: "Status",
    header: "Status",
    enableSorting: false,
    cell: ({ row: { original: r } }) =>
      r.status === "REQUESTED" && r.sellerDeadline ? (
        <Deadline dueAt={Date.parse(r.sellerDeadline)} />
      ) : (
        <StatusBadge status={r.status} />
      ),
  },
  {
    id: "Refund",
    header: "Refund",
    enableSorting: false,
    meta: { numeric: true },
    cell: ({ row }) => (
      <MoneyText amount={row.original.refundAmount} size="small" />
    ),
  },
];

export function Returns() {
  const [params] = useSearchParams();
  const status = (params.get("status") ?? "TO_DECIDE") as SellerReturnTab;
  const q = useSellerReturns({ status, page: params.get("page") ?? undefined });
  const everything = useSellerReturns({ size: COUNT_PAGE_SIZE });
  const counted = countsIfComplete(everything.data);
  const queue = TABS.find(([key]) => key === status)?.[1].toLowerCase();
  return (
    <>
      <PageHeader
        title="Returns"
        description="Decide within 48 hours. After that the return is approved automatically."
      />
      <div className="space-y-4">
        <QueueTabs
          label="Return status"
          noun="return"
          activeKey={status}
          tabs={TABS.map(([key, label, statuses]) => ({
            key,
            label,
            count: counted?.filter((r) => statuses.includes(r.status)).length,
            to: { search: `status=${key}` },
          }))}
        />
        {q.isError ? (
          <ErrorState retry={() => void q.refetch()} />
        ) : !q.data ? (
          <TableSkeleton columns={6} label="Loading returns" />
        ) : q.data.totalElements === 0 ? (
          <EmptyState
            title={`No returns in the ${queue ?? "selected"} queue.`}
            illustration="empty-queue"
          />
        ) : (
          <DataTable<SellerReturnSummary>
            data={q.data.content}
            columns={columns}
            total={q.data.totalElements}
            onRetry={() => void q.refetch()}
            searchable={false}
          />
        )}
      </div>
    </>
  );
}

type Dialog = "approve" | "reject" | "received" | null;

function Actions({ ret }: { ret: SellerReturnDetail }) {
  const action = useSellerReturnAction();
  const [dialog, setDialog] = useState<Dialog>(null);
  const { id, status } = ret;
  return (
    <Card className="grid gap-3 p-5">
      <h2 className="font-semibold">Actions</h2>
      {status === "REQUESTED" && (
        <>
          {ret.sellerDeadline && (
            <p>
              <Deadline dueAt={Date.parse(ret.sellerDeadline)} />
            </p>
          )}
          <Button
            className="min-h-11"
            disabled={action.isPending}
            onClick={() => setDialog("approve")}
          >
            Approve return
          </Button>
          <Button
            variant="destructive"
            className="min-h-11"
            disabled={action.isPending}
            onClick={() => setDialog("reject")}
          >
            Reject return
          </Button>
        </>
      )}
      {status === "APPROVED" && (
        <Button
          className="min-h-11"
          disabled={action.isPending}
          onClick={() => setDialog("received")}
        >
          Confirm received
        </Button>
      )}
      {status !== "REQUESTED" && status !== "APPROVED" && (
        <p className="text-sm text-muted-foreground">
          {status === "DISPUTED"
            ? "Support is reviewing this return."
            : "Nothing to do on this return."}
        </p>
      )}
      <ErrorText error={action.error} />
      <ConfirmDialog
        open={dialog === "approve"}
        onOpenChange={(open) => !open && setDialog(null)}
        title={`Approve ${ret.returnNumber}?`}
        description="The buyer will send the goods back. You refund after you confirm they arrived."
        confirmLabel="Approve return"
        reason={{ label: "Note to the buyer (optional)" }}
        onConfirm={(note) =>
          action.mutate({ id, action: "approve", ...(note ? { note } : {}) })
        }
      />
      <ConfirmDialog
        open={dialog === "reject"}
        onOpenChange={(open) => !open && setDialog(null)}
        title={`Reject ${ret.returnNumber}?`}
        description="The buyer sees your reason and can ask support to review."
        confirmLabel="Reject return"
        destructive
        reason={{ label: "Rejection reason", required: true }}
        onConfirm={(reason) => {
          if (reason) action.mutate({ id, action: "reject", reason });
        }}
      />
      <ConfirmDialog
        open={dialog === "received"}
        onOpenChange={(open) => !open && setDialog(null)}
        title="Confirm the goods arrived?"
        description={`The buyer is refunded ${ret.refundAmount.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}₫ from escrow. This cannot be undone.`}
        confirmLabel="Confirm received"
        onConfirm={() => action.mutate({ id, action: "confirm-received" })}
      />
    </Card>
  );
}

function Messages({ ret }: { ret: SellerReturnDetail }) {
  const action = useSellerReturnAction();
  const [text, setText] = useState("");
  const closed = ["REFUNDED", "CLOSED", "CANCELLED"].includes(ret.status);
  return (
    <Card className="p-5">
      <h2 className="font-semibold">Messages</h2>
      {ret.messages.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">No messages yet.</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {ret.messages.map((m) => (
            <li key={m.id} className="text-sm">
              <p className="text-xs text-muted-foreground">
                {m.from === "SELLER"
                  ? "You"
                  : m.from === "SHOPPER"
                    ? "Buyer"
                    : "Support"}{" "}
                · <RelativeTime value={m.at} />
              </p>
              <p>{m.text}</p>
            </li>
          ))}
        </ul>
      )}
      {!closed && (
        <form
          className="mt-4 grid gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const value = text.trim();
            if (!value) return;
            action.mutate(
              { id: ret.id, action: "messages", text: value },
              { onSuccess: () => setText("") },
            );
          }}
        >
          <label htmlFor="return-message" className="text-sm font-medium">
            Message the buyer
          </label>
          <textarea
            id="return-message"
            rows={2}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          />
          <Button
            type="submit"
            variant="secondary"
            className="min-h-11 justify-self-start"
            disabled={action.isPending || !text.trim()}
          >
            Send message
          </Button>
        </form>
      )}
    </Card>
  );
}

export function ReturnDetailPage() {
  const { id = "" } = useParams();
  const q = useSellerReturn(id);
  const ret = q.data;
  return (
    <>
      <PageHeader
        title={ret ? `Return ${ret.returnNumber}` : "Return"}
        back={{ label: "Returns", to: "/seller/returns" }}
      />
      {q.isError ? (
        <ErrorState retry={() => void q.refetch()} />
      ) : !ret ? (
        <TableSkeleton rows={4} columns={2} label="Loading return" />
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-[1fr_20rem]">
          <div className="space-y-5">
            <Card className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">Request</h2>
                <StatusBadge status={ret.status} />
              </div>
              <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-muted-foreground">Reason</dt>
                  <dd>{REASON_LABEL[ret.reason]}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Order</dt>
                  <dd>
                    <Link
                      className="text-primary underline"
                      to={`/seller/orders/${ret.orderId}`}
                    >
                      {ret.orderNumber}
                    </Link>
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Buyer</dt>
                  <dd>{ret.buyer}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Refund</dt>
                  <dd>
                    <MoneyText amount={ret.refundAmount} size="small" />
                  </dd>
                </div>
              </dl>
              {ret.comment && <p className="mt-3 text-sm">{ret.comment}</p>}
              {ret.rejectionReason && (
                <p className="mt-3 text-sm">
                  <span className="text-muted-foreground">Your reason: </span>
                  {ret.rejectionReason}
                </p>
              )}
              {ret.dispute && (
                <p className="mt-3 text-sm">
                  <span className="text-muted-foreground">
                    Buyer’s note to support:{" "}
                  </span>
                  {ret.dispute.note}
                  {ret.dispute.outcome &&
                    ` — Support decided: ${ret.dispute.outcome === "REFUND" ? "refund" : "release to seller"}.`}
                </p>
              )}
              {ret.photos.length > 0 && (
                <ul aria-label="Photos" className="mt-3 flex flex-wrap gap-2">
                  {ret.photos.map((p, i) => (
                    <li key={`${i}-${p.slice(0, 24)}`}>
                      {p.startsWith("data:") || p.startsWith("http") ? (
                        <ProductThumb
                          src={p}
                          alt={`Return photo ${i + 1}`}
                          size={72}
                        />
                      ) : (
                        <span className="inline-block rounded border border-border px-2 py-1 text-xs">
                          {p}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card className="p-5">
              <h2 className="font-semibold">Items</h2>
              <ul className="mt-3 divide-y divide-border">
                {ret.items.map((item) => (
                  <li key={item.orderItemId} className="flex gap-3 py-3">
                    <ProductThumb src={item.imageUrl} size={56} />
                    <div className="min-w-0 flex-1">
                      <span className="line-clamp-2">{item.name}</span>
                      <p className="text-sm text-muted-foreground">
                        {item.variantLabel && `${item.variantLabel} · `}Qty{" "}
                        {item.quantity}
                      </p>
                    </div>
                    <MoneyText
                      amount={String(Number(item.unitPrice) * item.quantity)}
                      size="small"
                    />
                  </li>
                ))}
              </ul>
            </Card>
            <Messages ret={ret} />
            <Card className="p-5">
              <h2 className="font-semibold">Timeline</h2>
              <ol className="mt-3 space-y-2 text-sm">
                {ret.timeline.map((t, i) => (
                  <li key={`${t.status}-${i}`} className="flex flex-wrap gap-2">
                    <StatusBadge status={t.status} />
                    <RelativeTime value={t.at} />
                    {t.note && (
                      <span className="text-muted-foreground">{t.note}</span>
                    )}
                  </li>
                ))}
              </ol>
            </Card>
          </div>
          <aside className="space-y-5">
            <Actions ret={ret} />
            {ret.refund && (
              <Card className="p-5 text-sm">
                <h2 className="font-semibold">Refund</h2>
                <p className="mt-2 flex items-center gap-2">
                  <MoneyText amount={ret.refund.amount} size="small" />
                  <StatusBadge status={ret.refund.status} />
                </p>
              </Card>
            )}
          </aside>
        </div>
      )}
    </>
  );
}
