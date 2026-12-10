import { useState, type FormEvent } from "react";
import { Send } from "lucide-react";
import { Button, IconButton } from "../../../components/ui/button";
import { Textarea } from "../../../components/ui/textarea";
import { StatusBadge } from "../../../components/shared";
import type {
  ReturnActor,
  ReturnDetail,
  ReturnItem,
  ReturnStatus,
} from "../../commerce/types";
import { formatOrderDateTime, lineTotal } from "../lib";
import { Amount } from "./Amount";

/** Shared by the shopper pages (W-21, W-22) and the admin returns screen (A-16). */

const STATUS_LABEL: Record<ReturnStatus, string> = {
  REQUESTED: "Waiting for seller",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  DISPUTED: "With support",
  REFUNDED: "Refunded",
  CLOSED: "Closed",
  CANCELLED: "Cancelled",
};
const STATUS_TONE: Partial<
  Record<
    ReturnStatus,
    "warning" | "neutral" | "success" | "danger" | "refunded"
  >
> = {
  REQUESTED: "warning",
  APPROVED: "success",
  REJECTED: "danger",
  DISPUTED: "warning",
  REFUNDED: "refunded",
  CLOSED: "neutral",
  CANCELLED: "neutral",
};

export function ReturnStatusBadge({ status }: { status: ReturnStatus }) {
  return (
    <StatusBadge
      status={status}
      tone={STATUS_TONE[status]}
      label={STATUS_LABEL[status]}
    />
  );
}

type Step = ReturnDetail["timeline"][number];
const ACTOR_LABEL: Record<ReturnActor, string> = {
  SHOPPER: "Buyer",
  SELLER: "Seller",
  SUPPORT: "Support",
  SYSTEM: "Automatic",
};
function stepTitle(step: Step) {
  switch (step.status) {
    case "REQUESTED":
      return "Return requested";
    case "APPROVED":
      return step.actor === "SYSTEM"
        ? "Approved automatically"
        : "Approved by the seller";
    case "RECEIVED":
      return "Seller received the goods";
    case "REJECTED":
      return "Rejected by the seller";
    case "DISPUTED":
      return "Sent to support";
    case "REFUNDED":
      return "Refunded";
    case "CLOSED":
      return "Closed by support";
    case "CANCELLED":
      return "Cancelled by the buyer";
  }
}

/** Newest first, like the order activity list. */
export function ReturnTimeline({ timeline }: { timeline: Step[] }) {
  const entries = [...timeline].reverse();
  return (
    <ol className="space-y-4 border-l border-border pl-5">
      {entries.map((step, i) => (
        <li key={`${step.status}-${step.at}`} className="relative text-sm">
          <span
            aria-hidden="true"
            className={`absolute -left-[27px] top-0.5 h-3.5 w-3.5 rounded-full border-2 border-background ${i === 0 ? "bg-primary" : "bg-border"}`}
          />
          <p className="flex flex-wrap items-baseline gap-x-2">
            <span className={i === 0 ? "font-semibold" : "font-medium"}>
              {stepTitle(step)}
            </span>
            <span className="text-xs text-muted-foreground">
              {ACTOR_LABEL[step.actor]}
            </span>
          </p>
          {step.note && step.status !== "REQUESTED" && (
            <p className="text-muted-foreground">{step.note}</p>
          )}
          <time
            dateTime={step.at}
            className="text-xs text-muted-foreground tabular-nums"
          >
            {formatOrderDateTime(step.at)}
          </time>
        </li>
      ))}
    </ol>
  );
}

export function ReturnItemsList({ items }: { items: ReturnItem[] }) {
  return (
    <ul className="divide-y divide-border border-y border-border">
      {items.map((item) => (
        <li
          key={item.orderItemId}
          className="grid grid-cols-[56px_minmax(0,1fr)_auto] gap-3 p-3 text-sm"
        >
          <img
            src={item.imageUrl}
            alt=""
            width={56}
            height={56}
            className="h-14 w-14 rounded-md bg-muted object-cover"
          />
          <span className="min-w-0">
            <span className="line-clamp-2 font-medium">{item.name}</span>
            <span className="block text-xs text-muted-foreground">
              {item.variantLabel} × {item.quantity}
            </span>
          </span>
          <span className="text-right tabular-nums">
            <Amount amount={lineTotal(item.unitPrice, item.quantity)} />
          </span>
        </li>
      ))}
    </ul>
  );
}

/** One photo tile: a private file as read back, or a local upload in progress. */
export interface PhotoItem {
  url: string;
  name: string;
  /** 0..1 while uploading; omitted when done. */
  progress?: number;
}

/** Photo thumbnails with an optional upload progress bar and remove button. */
export function PhotoGrid({
  photos,
  onRemove,
}: {
  photos: PhotoItem[];
  onRemove?: (index: number) => void;
}) {
  if (!photos.length) return null;
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Photos">
      {photos.map((photo, i) => {
        const uploading = photo.progress !== undefined && photo.progress < 1;
        return (
          <li key={`${i}-${photo.name}`} className="relative">
            {photo.url ? (
              <img
                src={photo.url}
                alt={`Photo ${i + 1}`}
                width={80}
                height={80}
                className="h-20 w-20 rounded-md border border-border bg-muted object-cover"
              />
            ) : (
              <span className="grid h-20 w-20 place-items-center rounded-md border border-border bg-muted px-1 text-center text-xs text-muted-foreground">
                {photo.name}
              </span>
            )}
            {uploading && (
              <progress
                aria-label={`Uploading photo ${i + 1}`}
                max={1}
                value={photo.progress}
                className="absolute inset-x-1 bottom-1 h-1 w-[calc(100%-0.5rem)] overflow-hidden rounded-full [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-background/70 [&::-webkit-progress-value]:bg-primary"
              />
            )}
            {onRemove && (
              <IconButton
                variant="secondary"
                size="sm"
                onClick={() => onRemove(i)}
                aria-label={`Remove photo ${i + 1}`}
                className="absolute -right-2 -top-2 rounded-full"
              >
                <span aria-hidden="true">×</span>
              </IconButton>
            )}
          </li>
        );
      })}
    </ul>
  );
}

const SENDER_LABEL = {
  SHOPPER: "Buyer",
  SELLER: "Seller",
  SUPPORT: "Support",
} as const;

/** Message thread; `onSend` is omitted when the return is closed for messages. */
export function ReturnMessages({
  messages,
  me,
  onSend,
  sending,
  error,
}: {
  messages: ReturnDetail["messages"];
  me: keyof typeof SENDER_LABEL;
  onSend?: (text: string) => Promise<void>;
  sending?: boolean;
  error?: string;
}) {
  const [text, setText] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    const value = text.trim();
    if (!value || !onSend) return;
    await onSend(value);
    setText("");
  }
  return (
    <div className="space-y-3">
      {messages.length === 0 ? (
        <p className="text-sm text-muted-foreground">No messages yet.</p>
      ) : (
        <ul className="space-y-2" aria-label="Messages">
          {messages.map((m) => (
            <li
              key={m.id}
              className={`max-w-[85%] rounded-lg px-3 py-2 text-sm ${m.from === me ? "ml-auto bg-primary/10" : "bg-muted"}`}
            >
              <p className="text-xs font-medium text-muted-foreground">
                {m.from === me ? "You" : SENDER_LABEL[m.from]}
              </p>
              <p className="whitespace-pre-wrap break-words">{m.text}</p>
              <time
                dateTime={m.at}
                className="text-xs text-muted-foreground tabular-nums"
              >
                {formatOrderDateTime(m.at)}
              </time>
            </li>
          ))}
        </ul>
      )}
      {onSend && (
        <form onSubmit={(e) => void submit(e)} className="space-y-2">
          <label htmlFor="return-message" className="sr-only">
            Message
          </label>
          <Textarea
            id="return-message"
            rows={2}
            maxLength={500}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Write a message"
          />
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button
            type="submit"
            variant="secondary"
            disabled={sending || !text.trim()}
            loading={sending}
            leadingIcon={<Send size={16} aria-hidden="true" />}
          >
            Send message
          </Button>
        </form>
      )}
    </div>
  );
}
