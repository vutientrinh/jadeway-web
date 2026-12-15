import { useId, useState } from "react";
import { FormField } from "../../components/shared";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";
import { Textarea } from "../../components/ui/textarea";
import { useSellerOrderAction } from "../commerce/api";

/** Reject needs a reason; the order is cancelled and the buyer refunded. */
export function RejectOrderDialog({
  order,
  onClose,
  onRejected,
}: {
  order: { id: string; orderNumber: string } | undefined;
  onClose: () => void;
  onRejected?: (id: string) => void;
}) {
  const reasonId = useId();
  const [reason, setReason] = useState("");
  const action = useSellerOrderAction();
  function close() {
    setReason("");
    action.reset();
    onClose();
  }
  return (
    <Dialog
      open={!!order}
      onOpenChange={(open) => {
        if (!open && !action.isPending) close();
      }}
    >
      <DialogContent>
        <DialogTitle>Reject {order?.orderNumber ?? "order"}?</DialogTitle>
        <DialogDescription className="my-4 text-sm text-muted-foreground">
          The order will be cancelled and refunded. This cannot be undone.
        </DialogDescription>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            const text = reason.trim();
            if (!order || !text || action.isPending) return;
            action.mutate(
              { id: order.id, action: "reject", reason: text },
              {
                onSuccess: () => {
                  close();
                  onRejected?.(order.id);
                },
              },
            );
          }}
        >
          <FormField
            id={reasonId}
            label="Rejection reason"
            required
            error={action.error?.message}
          >
            <Textarea
              rows={3}
              value={reason}
              readOnly={action.isPending}
              onChange={(event) => setReason(event.target.value)}
            />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              disabled={action.isPending}
              onClick={close}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="destructive"
              disabled={!reason.trim() || action.isPending}
              loading={action.isPending}
            >
              Reject order
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
