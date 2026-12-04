import { useState, type ChangeEvent, type FormEvent } from "react";
import { ArrowLeft, ImagePlus } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { ApiError } from "../../banking/client";
import { ErrorState, FormField } from "../../../components/shared";
import {
  useCreateReturn,
  useReturnable,
  useShopperOrder,
} from "../../commerce/api";
import type { ReturnReason, ReturnRefundTo } from "../../commerce/types";
import { Amount } from "../components/Amount";
import { PhotoGrid } from "../components/ReturnParts";
import { REASONS, REASON_LABEL } from "../returns";
import { QuantityStepper } from "../components/QuantityStepper";
import { ListSkeleton, StoreNotFound } from "../components/States";
import { errorMessage, useIdempotencyKey } from "../hooks";
import { formatOrderDateTime, lineTotal, sumMoney } from "../lib";
import { type } from "../type";

const MAX_PHOTOS = 5;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const control =
  "w-full rounded-md border border-input bg-background px-3 py-2 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

const readFile = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

/** W-21 Return request: pick items and quantities, a reason, photos and where the refund goes. */
export default function ReturnNewPage() {
  const [params] = useSearchParams();
  const orderId = params.get("order") ?? "";
  const navigate = useNavigate();
  const returnable = useReturnable(orderId);
  const order = useShopperOrder(orderId);
  const create = useCreateReturn();
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [reason, setReason] = useState<ReturnReason | "">("");
  const [comment, setComment] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [photoError, setPhotoError] = useState<string>();
  const [refundTo, setRefundTo] = useState<ReturnRefundTo>("WALLET");
  const [errors, setErrors] = useState<{ items?: string; reason?: string }>({});
  const [submitError, setSubmitError] = useState<string>();

  const lines = Object.entries(quantities)
    .filter(([, q]) => q > 0)
    .map(([orderItemId, quantity]) => ({ orderItemId, quantity }));
  const idem = useIdempotencyKey(
    JSON.stringify({ orderId, lines, reason, comment, photos, refundTo }),
  );

  if (!orderId)
    return (
      <StoreNotFound
        title="Choose an order to return"
        description="Open a delivered order and select Return items."
        to="/me/orders?tab=DELIVERED"
        linkLabel="View delivered orders"
      />
    );
  if (returnable.isError)
    return returnable.error instanceof ApiError &&
      returnable.error.status === 404 ? (
      <StoreNotFound
        title="Order not found"
        description="It may belong to another account, or the link is incomplete."
        to="/me/orders"
        linkLabel="View my orders"
      />
    ) : (
      <ErrorState
        message="Could not check whether this order can be returned."
        retry={() => void returnable.refetch()}
      />
    );
  if (returnable.isLoading || !returnable.data)
    return <ListSkeleton rows={2} label="Loading return options" />;

  const info = returnable.data;
  const backTo = `/me/orders/${orderId}`;
  if (!info.eligible)
    return (
      <div className="mx-auto max-w-prose space-y-4 py-6 text-center">
        <h1 className={type.h1}>This order can’t be returned</h1>
        <p role="status" className="text-muted-foreground">
          {info.reason ?? "This order is not eligible for a return."}
        </p>
        <Link
          to={backTo}
          className="inline-flex min-h-11 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90"
        >
          Back to the order
        </Link>
      </div>
    );

  const picked = info.items.filter((i) => (quantities[i.orderItemId] ?? 0) > 0);
  const refundAmount = sumMoney(
    picked.map((i) => lineTotal(i.unitPrice, quantities[i.orderItemId])),
  );

  function setQuantity(orderItemId: string, value: number) {
    setQuantities((q) => ({ ...q, [orderItemId]: value }));
    setErrors((e) => ({ ...e, items: undefined }));
  }
  async function addPhotos(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    setPhotoError(undefined);
    const room = MAX_PHOTOS - photos.length;
    if (files.length > room)
      setPhotoError(
        room > 0
          ? `You can add ${room} more ${room === 1 ? "photo" : "photos"}.`
          : `You can add up to ${MAX_PHOTOS} photos.`,
      );
    const accepted = files.slice(0, Math.max(0, room));
    if (accepted.some((f) => !f.type.startsWith("image/"))) {
      setPhotoError("Only image files can be added.");
      return;
    }
    if (accepted.some((f) => f.size > MAX_PHOTO_BYTES)) {
      setPhotoError("Each photo must be smaller than 5 MB.");
      return;
    }
    try {
      const urls = await Promise.all(accepted.map(readFile));
      setPhotos((current) => [...current, ...urls].slice(0, MAX_PHOTOS));
    } catch {
      setPhotoError("Could not read that photo. Try another file.");
    }
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    const next: typeof errors = {};
    if (!lines.length) next.items = "Choose at least one item to return.";
    if (!reason) next.reason = "Choose a reason.";
    setErrors(next);
    setSubmitError(undefined);
    if (Object.keys(next).length) return;
    try {
      const created = await create.mutateAsync({
        idempotencyKey: idem.key,
        orderId,
        items: lines,
        reason: reason as ReturnReason,
        ...(comment.trim() ? { comment: comment.trim() } : {}),
        photos,
        refundTo,
      });
      toast.success(`Return ${created.returnNumber} sent to the seller`);
      navigate(`/me/returns/${created.id}`);
    } catch (err) {
      setSubmitError(errorMessage(err, "Could not send the return request."));
      idem.renew();
    }
  }

  return (
    <form
      onSubmit={(e) => void submit(e)}
      noValidate
      className="mx-auto max-w-5xl space-y-6"
    >
      <header>
        <Link
          to={backTo}
          className="inline-flex min-h-11 items-center gap-1 text-sm text-primary hover:underline"
        >
          <ArrowLeft size={16} aria-hidden="true" />
          Back to the order
        </Link>
        <h1 className={type.h2}>Return items</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {order.data && (
            <>
              Order <code className="font-mono">{order.data.orderNumber}</code>{" "}
              from {order.data.seller.name}.{" "}
            </>
          )}
          {info.windowEndsAt && (
            <>
              You can return items until{" "}
              <time dateTime={info.windowEndsAt}>
                {formatOrderDateTime(info.windowEndsAt)}
              </time>
              .
            </>
          )}
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
        <div className="space-y-8">
          <fieldset aria-describedby={errors.items ? "items-error" : undefined}>
            <legend className={`mb-3 ${type.h3}`}>1. Choose items</legend>
            <ul className="divide-y divide-border border-y border-border">
              {info.items.map((item) => {
                const qty = quantities[item.orderItemId] ?? 0;
                const unavailable = item.maxQuantity < 1;
                const checkId = `return-item-${item.orderItemId}`;
                return (
                  <li
                    key={item.orderItemId}
                    className="grid grid-cols-[auto_56px_minmax(0,1fr)] items-center gap-3 p-3 text-sm sm:grid-cols-[auto_72px_minmax(0,1fr)_auto]"
                  >
                    <input
                      id={checkId}
                      type="checkbox"
                      disabled={unavailable}
                      checked={qty > 0}
                      onChange={(e) =>
                        setQuantity(item.orderItemId, e.target.checked ? 1 : 0)
                      }
                      className="h-5 w-5 accent-[var(--primary)]"
                    />
                    <img
                      src={item.imageUrl}
                      alt=""
                      width={72}
                      height={72}
                      className="h-14 w-14 rounded-md bg-muted object-cover sm:h-[72px] sm:w-[72px]"
                    />
                    <label htmlFor={checkId} className="min-w-0">
                      <span className="line-clamp-2 font-medium">
                        {item.name}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {item.variantLabel}
                      </span>
                      <span className="block text-xs">
                        <Amount amount={item.unitPrice} tone="muted" />
                        {unavailable
                          ? " · already returned"
                          : ` · up to ${item.maxQuantity}`}
                      </span>
                    </label>
                    {qty > 0 && (
                      <div className="col-span-3 col-start-1 sm:col-span-1 sm:col-start-auto">
                        <QuantityStepper
                          id={`return-qty-${item.orderItemId}`}
                          label={`Quantity of ${item.name}`}
                          value={qty}
                          max={item.maxQuantity}
                          onChange={(v) => setQuantity(item.orderItemId, v)}
                        />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            {errors.items && (
              <p
                id="items-error"
                role="alert"
                className="mt-2 text-sm text-destructive"
              >
                {errors.items}
              </p>
            )}
          </fieldset>

          <section className="space-y-4">
            <h2 className={type.h3}>2. Tell us what happened</h2>
            <FormField
              id="return-reason"
              label="Reason"
              required
              error={errors.reason}
            >
              <select
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value as ReturnReason);
                  setErrors((er) => ({ ...er, reason: undefined }));
                }}
                className={control}
              >
                <option value="">Choose a reason</option>
                {REASONS.map((r) => (
                  <option key={r} value={r}>
                    {REASON_LABEL[r]}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField id="return-comment" label="Details (optional)">
              <textarea
                rows={4}
                maxLength={500}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="What is wrong with the item?"
                className={control}
              />
            </FormField>
            <div>
              <p className="mb-1 text-sm font-medium" id="photos-label">
                Photos (optional, up to {MAX_PHOTOS})
              </p>
              <PhotoGrid
                photos={photos}
                onRemove={(i) =>
                  setPhotos((current) => current.filter((_, n) => n !== i))
                }
              />
              {photos.length < MAX_PHOTOS && (
                <label className="mt-2 inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-input px-4 text-sm font-medium hover:bg-muted focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring">
                  <ImagePlus size={16} aria-hidden="true" />
                  Add photos
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    aria-labelledby="photos-label"
                    onChange={(e) => void addPhotos(e)}
                    className="sr-only"
                  />
                </label>
              )}
              {photoError && (
                <p role="alert" className="mt-2 text-sm text-destructive">
                  {photoError}
                </p>
              )}
            </div>
          </section>

          <fieldset>
            <legend className={`mb-3 ${type.h3}`}>3. Refund to</legend>
            {(
              [
                [
                  "WALLET",
                  "My wallet",
                  "Back in your wallet as soon as the seller confirms receipt.",
                ],
                [
                  "ORIGINAL",
                  "Original payment method",
                  "Returned to the method you paid with.",
                ],
              ] as const
            ).map(([value, label, help]) => (
              <label
                key={value}
                className="flex min-h-11 items-start gap-3 py-2 text-sm"
              >
                <input
                  type="radio"
                  name="refund-to"
                  value={value}
                  checked={refundTo === value}
                  onChange={() => setRefundTo(value)}
                  className="mt-0.5 h-4 w-4 accent-[var(--primary)]"
                />
                <span>
                  <span className="block font-medium">{label}</span>
                  <span className="block text-muted-foreground">{help}</span>
                </span>
              </label>
            ))}
          </fieldset>
        </div>

        <aside
          aria-labelledby="return-summary"
          className="space-y-3 rounded-lg border border-border bg-card p-4 lg:sticky lg:top-4"
        >
          <h2 id="return-summary" className="font-semibold">
            Summary
          </h2>
          <dl className="space-y-1 text-sm">
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Items to return</dt>
              <dd className="tabular-nums">
                {picked.reduce((n, i) => n + quantities[i.orderItemId], 0)}
              </dd>
            </div>
            <div className="flex justify-between gap-2 border-t border-border pt-2 font-semibold">
              <dt>Refund amount</dt>
              <dd>
                <Amount amount={refundAmount} />
              </dd>
            </div>
          </dl>
          <p className="text-xs text-muted-foreground">
            Shipping fees are not refunded. The seller has 48 hours to decide.
          </p>
          {submitError && (
            <p role="alert" className="text-sm text-destructive">
              {submitError}
            </p>
          )}
          <button
            type="submit"
            disabled={create.isPending}
            className="min-h-11 w-full rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
          >
            {create.isPending ? "Sending…" : "Send return request"}
          </button>
        </aside>
      </div>
    </form>
  );
}
