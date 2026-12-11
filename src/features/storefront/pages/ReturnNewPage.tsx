import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { ArrowLeft, ImagePlus } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { ApiError } from "../../banking/client";
import { ErrorState, FormField } from "../../../components/shared";
import { Button } from "../../../components/ui/button";
import { Checkbox } from "../../../components/ui/checkbox";
import { Input } from "../../../components/ui/input";
import { Radio } from "../../../components/ui/radio";
import { Select } from "../../../components/ui/select";
import { Textarea } from "../../../components/ui/textarea";
import {
  useCreateReturn,
  useReturnable,
  useShopperOrder,
} from "../../commerce/api";
import type { ReturnReason, ReturnRefundTo } from "../../commerce/types";
import { ReturnableOrders } from "../components/InfoCards";
import { Amount } from "../components/Amount";
import { PhotoGrid } from "../components/ReturnParts";
import { REASONS, REASON_LABEL } from "../returns";
import { QuantityStepper } from "../components/QuantityStepper";
import { ListSkeleton, StoreNotFound } from "../components/States";
import { errorMessage, useIdempotencyKey } from "../hooks";
import { formatOrderDateTime, lineTotal, sumMoney } from "../lib";
import { type } from "../type";
import {
  UPLOAD_LIMITS,
  acceptFor,
  uploadFile,
  validateCount,
  validateFile,
} from "../../../lib/uploads";

const MAX_PHOTOS = UPLOAD_LIMITS.RETURN_PHOTO.maxCount;

/** A photo being uploaded or uploaded; `uploadId` appears when the PUT finished. */
interface PhotoEntry {
  key: string;
  name: string;
  previewUrl: string;
  progress: number;
  uploadId?: string;
}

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
  const [photos, setPhotos] = useState<PhotoEntry[]>([]);
  const [photoError, setPhotoError] = useState<string>();
  // Local previews are object URLs: release them when the page goes away.
  const previews = useRef<string[]>([]);
  useEffect(() => {
    previews.current = photos.map((p) => p.previewUrl);
  }, [photos]);
  useEffect(
    () => () => previews.current.forEach((url) => URL.revokeObjectURL(url)),
    [],
  );
  const fileInput = useRef<HTMLInputElement>(null);
  const [refundTo, setRefundTo] = useState<ReturnRefundTo>("WALLET");
  const [errors, setErrors] = useState<{ items?: string; reason?: string }>({});
  const [submitError, setSubmitError] = useState<string>();

  const lines = Object.entries(quantities)
    .filter(([, q]) => q > 0)
    .map(([orderItemId, quantity]) => ({ orderItemId, quantity }));
  const idem = useIdempotencyKey(
    JSON.stringify({
      orderId,
      lines,
      reason,
      comment,
      photos: photos.map((p) => p.uploadId ?? p.key),
      refundTo,
    }),
  );

  if (!orderId)
    return (
      <div className="mx-auto max-w-2xl">
        <StoreNotFound
          title="Choose an order to return"
          description="Open a delivered order and select Return items."
          to="/me/orders?status=DELIVERED"
          linkLabel="View delivered orders"
        />
        <ReturnableOrders />
      </div>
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
        <Button asChild>
          <Link to={backTo}>Back to the order</Link>
        </Button>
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
  function addPhotos(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    setPhotoError(undefined);
    const accepted = files.slice(0, Math.max(0, MAX_PHOTOS - photos.length));
    if (files.length > accepted.length)
      setPhotoError(
        validateCount("RETURN_PHOTO", photos.length, files.length)?.replace(
          /files?\.$/,
          "photos.",
        ),
      );
    for (const file of accepted) {
      const invalid = validateFile("RETURN_PHOTO", file);
      if (invalid) {
        setPhotoError(invalid);
        continue;
      }
      const key = crypto.randomUUID();
      const previewUrl = URL.createObjectURL(file);
      setPhotos((current) => [
        ...current,
        { key, name: file.name, previewUrl, progress: 0 },
      ]);
      const patch = (change: Partial<PhotoEntry>) =>
        setPhotos((current) =>
          current.map((p) => (p.key === key ? { ...p, ...change } : p)),
        );
      uploadFile("RETURN_PHOTO", file, (progress) => patch({ progress }))
        .then(({ uploadId }) => patch({ uploadId, progress: 1 }))
        .catch((err: unknown) => {
          URL.revokeObjectURL(previewUrl);
          setPhotos((current) => current.filter((p) => p.key !== key));
          setPhotoError(errorMessage(err, "Could not upload that photo."));
        });
    }
  }
  const uploading = photos.some((p) => !p.uploadId);
  async function submit(e: FormEvent) {
    e.preventDefault();
    const next: typeof errors = {};
    if (!lines.length) next.items = "Choose at least one item to return.";
    if (!reason) next.reason = "Choose a reason.";
    setErrors(next);
    setSubmitError(undefined);
    if (Object.keys(next).length) return;
    if (uploading) {
      setSubmitError("Wait for the photos to finish uploading.");
      return;
    }
    try {
      const created = await create.mutateAsync({
        idempotencyKey: idem.key,
        orderId,
        items: lines,
        reason: reason as ReturnReason,
        ...(comment.trim() ? { comment: comment.trim() } : {}),
        photos: photos.map((p) => ({ uploadId: p.uploadId! })),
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
                    <Checkbox
                      id={checkId}
                      aria-label={item.name}
                      disabled={unavailable}
                      checked={qty > 0}
                      onChange={(e) =>
                        setQuantity(item.orderItemId, e.target.checked ? 1 : 0)
                      }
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
              <Select
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value as ReturnReason);
                  setErrors((er) => ({ ...er, reason: undefined }));
                }}
              >
                <option value="">Choose a reason</option>
                {REASONS.map((r) => (
                  <option key={r} value={r}>
                    {REASON_LABEL[r]}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField id="return-comment" label="Details (optional)">
              <Textarea
                rows={4}
                maxLength={500}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="What is wrong with the item?"
              />
            </FormField>
            <div>
              <p className="mb-1 text-sm font-medium" id="photos-label">
                Photos (optional, up to {MAX_PHOTOS})
              </p>
              <PhotoGrid
                photos={photos.map((p) => ({
                  url: p.previewUrl,
                  name: p.name,
                  progress: p.progress,
                }))}
                onRemove={(i) =>
                  setPhotos((current) => {
                    URL.revokeObjectURL(current[i]?.previewUrl ?? "");
                    return current.filter((_, n) => n !== i);
                  })
                }
              />
              {photos.length < MAX_PHOTOS && (
                <>
                  <Button
                    variant="secondary"
                    className="mt-2"
                    onClick={() => fileInput.current?.click()}
                    leadingIcon={<ImagePlus size={16} aria-hidden="true" />}
                  >
                    Add photos
                  </Button>
                  <Input
                    ref={fileInput}
                    type="file"
                    accept={acceptFor("RETURN_PHOTO")}
                    multiple
                    aria-labelledby="photos-label"
                    onChange={addPhotos}
                    className="hidden"
                  />
                </>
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
              <Radio
                key={value}
                name="refund-to"
                value={value}
                checked={refundTo === value}
                onChange={() => setRefundTo(value)}
                className="w-full items-start py-2 [&>input]:mt-0.5"
                label={
                  <span>
                    <span className="block font-medium">{label}</span>
                    <span className="block text-muted-foreground">{help}</span>
                  </span>
                }
              />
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
          <Button
            type="submit"
            disabled={create.isPending}
            loading={create.isPending}
            className="w-full"
          >
            {create.isPending ? "Sending…" : "Send return request"}
          </Button>
        </aside>
      </div>
    </form>
  );
}
