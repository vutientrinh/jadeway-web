import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import type { SellerOrderDetail } from "../commerce/types";
import "./packing-slip.css";
export function PackingSlip({
  order,
  close,
}: {
  order: SellerOrderDetail;
  close: () => void;
}) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent className="packing-slip max-h-[90dvh] space-y-4 overflow-y-auto">
        <DialogTitle className="text-h3 font-semibold">
          Packing slip
        </DialogTitle>
        <DialogDescription className="font-mono">
          {order.orderNumber}
        </DialogDescription>
        <p>{order.seller.name}</p>
        <address className="not-italic">
          <strong>{order.shippingAddress.recipient}</strong> ·{" "}
          {order.buyer.maskedPhone}
          <br />
          {order.shippingAddress.address}
        </address>
        <ul className="divide-y divide-border border-y border-border">
          {order.items.map((item) => (
            <li className="flex justify-between gap-4 py-3" key={item.id}>
              <span>
                {item.name}
                <br />
                {item.variantLabel}
              </span>
              <strong className="whitespace-nowrap tabular-nums">
                Qty {item.quantity}
              </strong>
            </li>
          ))}
        </ul>
        <div className="flex justify-end gap-2 print:hidden">
          <Button variant="secondary" onClick={close}>
            Close
          </Button>
          <Button onClick={() => window.print()}>Print</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
