import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from "react";
import { Textarea } from "../../components/ui/textarea";
import { useNavigate } from "react-router-dom";
import { ArrowDown, ArrowUp, Check, ImagePlus, Plus, X } from "lucide-react";
import Big from "big.js";
import { Button, IconButton } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { SearchCombobox } from "../../components/SearchCombobox";
import { ConfirmDialog, FormField, MoneyText } from "../../components/shared";
import { Card } from "../../components/ui/card";
import {
  ProductCardView,
  type CardProduct,
} from "../storefront/components/ProductCard";
import {
  useCategories,
  useSaveSellerProduct,
  useSellerProductAction,
  useSellerSettings,
} from "../commerce/api";
import type { Category, ProductDetail, ProductWrite } from "../commerce/types";
import { existingItem, useUploadItems } from "./useUploadItems";
import { Meter } from "../../components/ui/meter";
import { UPLOAD_LIMITS, acceptFor, readVideoDuration } from "../../lib/uploads";
import { MoneyInput } from "./MoneyInput";
import { useUnsavedGuard } from "./useUnsavedGuard";
import { SaveStatus } from "./SaveStatus";
import { SegmentedControl } from "../../components/ui/segmented-control";
import { toast } from "sonner";
import {
  compareAtTooLow,
  generateVariantMatrix,
  productWriteFromDraft,
  validateProductDraft,
  type ProductDraft,
  type ProductFormErrors,
} from "./product-form-utils";

const sectionClass = "scroll-mt-36 rounded-lg border border-border bg-card p-5";
const SECTIONS = [
  ["basic-info", "Basic info"],
  ["media", "Media"],
  ["options", "Options & variants"],
  ["shipping", "Shipping"],
  ["attributes", "Category attributes"],
] as const;
const fieldClass = "grid gap-2 text-small font-medium";
const inputClass = "min-h-11 text-body";
const defaultVariant: ProductWrite["variants"][number] = {
  sku: "",
  options: {},
  price: "",
  stock: 0,
  weightGrams: 500,
};

function categoryPath(category: Category, categories: Category[]) {
  const parent = categories.find((item) => item.id === category.parentId);
  return parent ? `${parent.name} / ${category.name}` : category.name;
}

function productSnapshot(product?: ProductDetail) {
  const payload = productWriteFromDraft(
    {
      name: product?.name ?? "",
      categorySlug: product?.category.slug ?? "",
      description: product?.description ?? "",
      images: (product?.images ?? []).map((url) => ({ url })),
      options: product?.options ?? [],
      variants: product?.variants ?? [{ ...defaultVariant }],
    },
    product?.attributes ?? [],
  );
  if (product?.shippingDimensions)
    payload.shippingDimensions = product.shippingDimensions;
  return JSON.stringify(payload);
}

function InlineError({ id, children }: { id: string; children?: string }) {
  return children ? (
    <p id={id} className="text-sm font-normal text-destructive">
      {children}
    </p>
  ) : null;
}

function ProductPreview({
  product,
  hasPrice,
  checklist,
}: {
  product: CardProduct;
  hasPrice: boolean;
  checklist: { label: string; complete: boolean }[];
}) {
  return (
    <aside
      className="h-fit xl:sticky xl:top-20 xl:max-h-[calc(100dvh-10rem)] xl:overflow-y-auto"
      aria-label="Live product preview"
    >
      <Card className="p-4">
        <h2 className="font-semibold">Live preview</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          The card shoppers see in search results and lists.
        </p>
        <div className="mx-auto mt-4 grid max-w-60">
          <ProductCardView product={product} showAction />
        </div>
        {!hasPrice && (
          <p className="mt-2 text-center text-sm text-muted-foreground">
            Set a price to see it on the card.
          </p>
        )}
        <div className="mt-4 border-t border-border pt-4">
          <h3 className="text-sm font-semibold">Completeness</h3>
          <ul className="mt-2 grid gap-2 text-sm">
            {checklist.map(({ label, complete }) => (
              <li key={label} className="flex items-center gap-2">
                <span
                  className={
                    complete ? "text-status-completed" : "text-muted-foreground"
                  }
                  aria-hidden="true"
                >
                  {complete ? <Check size={16} /> : "○"}
                </span>
                <span>{label}</span>
                <span className="sr-only">
                  {complete ? "(done)" : "(to do)"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </Card>
    </aside>
  );
}

export function ProductForm({ product }: { product?: ProductDetail }) {
  const navigate = useNavigate();
  const formRef = useRef<HTMLFormElement>(null);
  const categories = useCategories();
  const save = useSaveSellerProduct();
  const submitReview = useSellerProductAction({ quiet: true });
  const settings = useSellerSettings();
  const [activeSection, setActiveSection] = useState<string>(SECTIONS[0][0]);
  const [name, setName] = useState(product?.name ?? "");
  const [categorySlug, setCategorySlug] = useState(
    product?.category.slug ?? "",
  );
  const [description, setDescription] = useState(product?.description ?? "");
  const gallery = useUploadItems(
    "PRODUCT_IMAGE",
    (product?.images ?? []).map((url, index) =>
      existingItem(url, `Image ${index + 1}`),
    ),
  );
  const [videoSeconds, setVideoSeconds] = useState<number>();
  // Reads the length once: it is both the 60 s check and the `durationSeconds` sent with the video.
  const checkVideo = useCallback(async (file: File) => {
    const seconds = await readVideoDuration(file);
    setVideoSeconds(Math.round(seconds));
    return seconds > (UPLOAD_LIMITS.PRODUCT_VIDEO.maxSeconds ?? 60)
      ? UPLOAD_LIMITS.PRODUCT_VIDEO.message
      : null;
  }, []);
  const videoSlot = useUploadItems(
    "PRODUCT_VIDEO",
    product?.video ? [existingItem(product.video.url, "Product video")] : [],
    checkVideo,
  );
  const images = gallery.refs;
  const uploading = gallery.uploading || videoSlot.uploading;
  const [variants, setVariants] = useState<ProductWrite["variants"]>(
    product?.variants ?? [{ ...defaultVariant }],
  );
  const [options, setOptions] = useState(product?.options ?? []);
  const [attributes, setAttributes] = useState<ProductWrite["attributes"]>(
    product?.attributes ?? [],
  );
  const [dimensions, setDimensions] = useState(
    product?.shippingDimensions ?? { lengthCm: 0, widthCm: 0, heightCm: 0 },
  );
  const [savedCount, setSavedCount] = useState(0);
  const [attachedVideoId, setAttachedVideoId] = useState<string>();
  // Whether the server holds a video: a removal only needs sending while it does.
  const [hasStoredVideo, setHasStoredVideo] = useState(!!product?.video);
  const [bulkPrice, setBulkPrice] = useState("");
  const [bulkStock, setBulkStock] = useState("");
  const [errors, setErrors] = useState<ProductFormErrors>({});
  const [serverError, setServerError] = useState("");
  const [valueInputs, setValueInputs] = useState<Record<number, string>>({});
  const [persistedId, setPersistedId] = useState(product?.id);
  const [savingForReview, setSavingForReview] = useState(false);
  const [initialSnapshot, setInitialSnapshot] = useState(
    () => `${productSnapshot(product)}|video:${product?.video?.url ?? ""}`,
  );
  const [pendingNavigation, setPendingNavigation] = useState<string | null>(
    null,
  );

  const draft: ProductDraft = {
    name,
    categorySlug,
    description,
    images,
    options,
    variants,
  };
  const data = productWriteFromDraft(draft, attributes);
  const hasDimensions = Object.values(dimensions).some((value) => value > 0);
  data.shippingDimensions = hasDimensions ? dimensions : undefined;
  // {uploadId} sets or replaces the video, null removes the stored one, absent keeps it.
  const videoRef = videoSlot.refs[0];
  // An upload id already attached by an earlier save is left out (missing = keep).
  if (
    videoRef &&
    "uploadId" in videoRef &&
    videoRef.uploadId !== attachedVideoId
  )
    data.video =
      videoSeconds === undefined
        ? videoRef
        : { ...videoRef, durationSeconds: videoSeconds };
  else if (!videoRef && !videoSlot.uploading && hasStoredVideo)
    data.video = null;
  // The video is tracked by identity, not by the write shape, so a removal that was saved
  // (the write then drops `video`) does not look like a change.
  const videoKey = videoRef
    ? "uploadId" in videoRef
      ? videoRef.uploadId
      : videoRef.url
    : "";
  const snapshot = `${JSON.stringify({ ...data, video: undefined })}|video:${videoKey}`;
  const isDirty =
    snapshot !== initialSnapshot ||
    Object.values(valueInputs).some((value) => value.trim().length > 0);
  const canLeave = !isDirty || save.isPending || submitReview.isPending;
  const requestNavigation = (to: string) => {
    if (canLeave) navigate(to);
    else setPendingNavigation(to);
  };
  useUnsavedGuard(!canLeave, setPendingNavigation);
  // Set by a chip click so its own scroll does not move the highlight elsewhere.
  const jumping = useRef(false);
  useEffect(() => {
    // The active chip is the last section whose top has passed the sticky bars.
    const onScroll = () => {
      if (jumping.current) {
        jumping.current = false;
        return;
      }
      const root = document.documentElement;
      let current: string = SECTIONS[0][0];
      for (const [id] of SECTIONS) {
        const section = document.getElementById(id);
        if (section && section.getBoundingClientRect().top <= 160) current = id;
      }
      if (window.innerHeight + window.scrollY >= root.scrollHeight - 2)
        current = SECTIONS[SECTIONS.length - 1][0];
      setActiveSection(current);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const selectedCategory = categories.data?.find(
    (item) => item.slug === categorySlug,
  );
  const categoryOptions = useMemo(
    () =>
      (categories.data ?? []).map((item) => ({
        value: item.slug,
        label: categoryPath(item, categories.data ?? []),
      })),
    [categories.data],
  );
  const customFields = selectedCategory?.attributes ?? [];
  const prices = variants
    .map((variant) => variant.price)
    .filter((price) => /^\d+$/.test(price))
    .sort((a, b) => (new Big(a).lt(b) ? -1 : new Big(a).gt(b) ? 1 : 0));
  const isAmount = (value?: string) => !!value && /^\d+$/.test(value);
  // Shoppers see the first variant's price on the card.
  const first = variants[0];
  const preview: CardProduct = {
    id: product?.id ?? "preview",
    slug: product?.slug ?? "",
    name: name.trim() || "Untitled product",
    imageUrl: gallery.items[0]?.src ?? "",
    price: isAmount(first?.price) ? first.price : "0",
    // The listing keeps its own list price until a variant sets one.
    compareAtPrice: isAmount(first?.compareAtPrice)
      ? first.compareAtPrice
      : product?.compareAtPrice,
    rating: product?.rating ?? "0",
    ratingCount: product?.ratingCount ?? 0,
    soldCount: product?.soldCount ?? 0,
    variantCount: variants.length,
    seller: product?.seller ?? {
      id: "preview",
      slug: "",
      name: settings.data?.shopName ?? "Your shop",
      location: settings.data?.location ?? "",
      rating: "0",
    },
    inStock: variants.some((variant) => variant.stock > 0),
  };
  const checklist = [
    { label: "Add 3 or more images", complete: images.length >= 3 },
    { label: "Set a product name", complete: !!name.trim() },
    { label: "Choose a category", complete: !!categorySlug },
    { label: "Write a description", complete: !!description.trim() },
    {
      label: "Set a price and SKU",
      complete: variants.every(
        (variant) => !!variant.price && !!variant.sku.trim(),
      ),
    },
  ];

  const setField = (
    field: keyof ProductFormErrors,
    value: string,
    setter: (next: string) => void,
  ) => {
    setter(value);
    if (errors[field]) {
      const nextErrors = { ...errors };
      delete nextErrors[field];
      setErrors(nextErrors);
    }
  };

  const onFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files)
      void gallery.add(event.target.files).then((ok) => {
        if (ok) videoSlot.setError("");
      });
    event.target.value = "";
  };

  const onVideoChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files)
      void videoSlot.add(event.target.files, true).then((ok) => {
        if (ok) gallery.setError("");
      });
    event.target.value = "";
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (event.dataTransfer.files.length)
      void gallery.add(event.dataTransfer.files);
  };

  const updateOptions = (next: typeof options) => {
    setOptions(next);
    setVariants((current) => generateVariantMatrix(next, current));
    setErrors((current) => ({ ...current, variants: undefined }));
  };

  const updateVariant = (
    index: number,
    key: keyof ProductWrite["variants"][number],
    value: string,
  ) => {
    setVariants((current) =>
      current.map((variant, row) =>
        row !== index
          ? variant
          : {
              ...variant,
              [key]:
                key === "stock" || key === "weightGrams"
                  ? Number(value)
                  : value,
            },
      ),
    );
    if (errors.variants)
      setErrors((current) => ({ ...current, variants: undefined }));
  };

  const validateVariantsOnBlur = () => {
    const validation = validateProductDraft(draft);
    setErrors((current) => ({
      ...current,
      variants: validation.variants,
    }));
  };

  const updateOptionValue = (index: number, value: string) => {
    const option = options[index];
    if (!option || !value.trim()) return;
    if (
      option.values.some(
        (item) => item.toLowerCase() === value.trim().toLowerCase(),
      )
    ) {
      setValueInputs((current) => ({ ...current, [index]: "" }));
      return;
    }
    updateOptions(
      options.map((item, row) =>
        row === index
          ? { ...item, values: [...item.values, value.trim()] }
          : item,
      ),
    );
  };

  const setAttributeValue = (attributeName: string, value: string) => {
    setAttributes((current) => {
      const found = current.some((item) => item.name === attributeName);
      return found
        ? current.map((item) =>
            item.name === attributeName ? { ...item, value } : item,
          )
        : [...current, { name: attributeName, value }];
    });
  };

  const saveProduct = async (forReview: boolean) => {
    setServerError("");
    gallery.setError("");
    videoSlot.setError("");
    setSavingForReview(forReview);
    const result = validateProductDraft(draft, forReview);
    setErrors(result);
    if (Object.keys(result).length) {
      setSavingForReview(false);
      requestAnimationFrame(() => {
        if (result.name)
          formRef.current
            ?.querySelector<HTMLInputElement>('[name="name"]')
            ?.focus();
        else if (result.categorySlug)
          formRef.current
            ?.querySelector<HTMLButtonElement>('button[aria-label="Category"]')
            ?.focus();
        else if (result.description)
          formRef.current
            ?.querySelector<HTMLTextAreaElement>('[name="description"]')
            ?.focus();
        else if (result.images)
          formRef.current
            ?.querySelector<HTMLInputElement>('[name="image-upload"]')
            ?.focus();
        else
          formRef.current
            ?.querySelector<HTMLInputElement>('[aria-invalid="true"]')
            ?.focus();
      });
      return;
    }
    try {
      const saved = await save.mutateAsync({
        id: persistedId,
        data,
      });
      setPersistedId(saved.id);
      if (data.video && "uploadId" in data.video)
        setAttachedVideoId(data.video.uploadId);
      setHasStoredVideo(
        !!data.video || (data.video === undefined && hasStoredVideo),
      );
      setInitialSnapshot(snapshot);
      setSavedCount((n) => n + 1);
      if (forReview) {
        await submitReview.mutateAsync({ id: saved.id, action: "submit" });
      }
      toast.success(forReview ? "Submitted for review" : "Draft saved");
      navigate(`/seller/products/${saved.id}`);
    } catch (error) {
      setServerError(
        error instanceof Error ? error.message : "Unable to save product.",
      );
    } finally {
      setSavingForReview(false);
    }
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void saveProduct(false);
  };

  const fieldError = (field: keyof ProductFormErrors) => errors[field];

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate>
      {Object.keys(errors).length > 0 && (
        <div
          role="alert"
          className="mb-5 rounded-md border border-destructive/40 bg-destructive/5 p-4 text-sm"
        >
          <h2 className="font-semibold">Fix these fields before saving</h2>
          <ul className="mt-2 list-disc pl-5">
            {Object.values(errors)
              .filter(Boolean)
              .map((message) => (
                <li key={message}>{message}</li>
              ))}
          </ul>
        </div>
      )}
      {serverError && (
        <p
          role="alert"
          className="mb-5 rounded-md border border-destructive/40 p-4 text-sm text-destructive"
        >
          {serverError}
        </p>
      )}
      <ConfirmDialog
        open={pendingNavigation !== null}
        onOpenChange={(open) => {
          if (!open) setPendingNavigation(null);
        }}
        title="Discard unsaved changes?"
        description="You have unsaved product changes. Leave and discard them?"
        confirmLabel="Leave without saving"
        destructive
        onConfirm={() => {
          if (pendingNavigation) navigate(pendingNavigation);
        }}
      />

      <div className="grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="grid min-w-0 grid-cols-1 content-start gap-5">
          <div className="sticky top-16 z-20 bg-background py-2">
            <SegmentedControl
              mode="nav"
              label="Product form sections"
              value={activeSection}
              onValueChange={(id) => {
                // Scroll here: a hash change would reach the app's scroll
                // manager as a history move and jump back to the top.
                setActiveSection(id);
                jumping.current = true;
                document.getElementById(id)?.scrollIntoView?.();
              }}
              segments={SECTIONS.map(([id, label]) => ({
                value: id,
                label,
              }))}
            />
          </div>

          <section id="basic-info" className={sectionClass}>
            <h2 className="text-lg font-semibold">Basic info</h2>
            <p className="mb-4 mt-1 text-sm text-muted-foreground">
              Give shoppers the details they need to find your product.
            </p>
            <div className="grid gap-4">
              <FormField
                id="product-name"
                label="Product name"
                required
                counter={{ value: name.length, max: 120 }}
                error={fieldError("name")}
              >
                <Input
                  name="name"
                  autoComplete="off"
                  maxLength={120}
                  className="min-h-11"
                  value={name}
                  onChange={(event) =>
                    setField("name", event.target.value, setName)
                  }
                  onBlur={() => {
                    if (!name.trim())
                      setErrors((current) => ({
                        ...current,
                        name: "Enter a product name.",
                      }));
                  }}
                />
              </FormField>
              <div className={fieldClass}>
                <span>
                  Category <span className="text-destructive">*</span>
                </span>
                {categories.isLoading ? (
                  <div
                    role="status"
                    className="h-11 rounded-sm skeleton"
                    aria-label="Loading categories"
                  />
                ) : categories.isError ? (
                  <div role="alert" className="text-sm text-destructive">
                    Categories could not load.{" "}
                    <Button
                      variant="secondary"
                      className="min-h-11"
                      onClick={() => void categories.refetch()}
                    >
                      Retry
                    </Button>
                  </div>
                ) : (
                  <SearchCombobox
                    label="Category"
                    value={categorySlug}
                    options={categoryOptions}
                    onChange={(value) => {
                      setCategorySlug(value);
                      const nextCategory = categories.data?.find(
                        (item) => item.slug === value,
                      );
                      const accepted = new Set(nextCategory?.attributes ?? []);
                      setAttributes((current) =>
                        current.filter((item) => accepted.has(item.name)),
                      );
                      setErrors((current) => ({
                        ...current,
                        categorySlug: undefined,
                      }));
                    }}
                  />
                )}
                <InlineError id="category-error">
                  {fieldError("categorySlug")}
                </InlineError>
              </div>
              <FormField
                id="product-description"
                label="Description"
                required
                counter={{ value: description.length, max: 3000 }}
                error={fieldError("description")}
              >
                <Textarea
                  name="description"
                  maxLength={3000}
                  value={description}
                  onChange={(event) =>
                    setField("description", event.target.value, setDescription)
                  }
                  onBlur={() => {
                    if (!description.trim())
                      setErrors((current) => ({
                        ...current,
                        description: "Add a product description.",
                      }));
                  }}
                  className="min-h-32"
                />
              </FormField>
            </div>
          </section>

          <section id="media" className={sectionClass}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold">Media</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Add up to {UPLOAD_LIMITS.PRODUCT_IMAGE.maxCount} images (JPG,
                  PNG or WebP, 5 MB each). The first image is the cover.
                </p>
              </div>
              <span className="text-sm tabular-nums text-muted-foreground">
                {gallery.items.length}/{UPLOAD_LIMITS.PRODUCT_IMAGE.maxCount}
              </span>
            </div>
            <div
              onDragOver={(event) => event.preventDefault()}
              onDrop={onDrop}
              className="mt-4 rounded-md border border-dashed border-border p-5 text-center"
            >
              <ImagePlus
                className="mx-auto mb-2 text-muted-foreground"
                aria-hidden="true"
              />
              <p className="text-sm">Drop images here or choose files</p>
              <Button
                asChild
                variant="secondary"
                className="mt-3 cursor-pointer has-[:focus-visible]:border-ring has-[:focus-visible]:[box-shadow:var(--focus-ring)]"
              >
                <label>
                  Add images
                  <input
                    name="image-upload"
                    type="file"
                    accept={acceptFor("PRODUCT_IMAGE")}
                    multiple
                    disabled={
                      gallery.items.length >=
                      UPLOAD_LIMITS.PRODUCT_IMAGE.maxCount
                    }
                    onChange={onFileChange}
                    className="sr-only"
                    aria-label="Add product images"
                    aria-invalid={!!fieldError("images")}
                    aria-describedby={
                      fieldError("images") ? "images-error" : undefined
                    }
                  />
                </label>
              </Button>
            </div>
            {gallery.error && (
              <p role="alert" className="mt-3 text-sm text-destructive">
                {gallery.error}
              </p>
            )}
            {fieldError("images") && (
              <p id="images-error" className="mt-3 text-sm text-destructive">
                {fieldError("images")}
              </p>
            )}
            {gallery.items.length > 0 && (
              <ul
                className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(220px,1fr))]"
                aria-label="Product images"
              >
                {gallery.items.map((item, index) => (
                  <li
                    key={item.key}
                    className="overflow-hidden rounded-md border border-border"
                  >
                    <div className="relative aspect-square bg-muted">
                      {item.src && (
                        <img
                          src={item.src}
                          alt={`Product image ${index + 1}`}
                          width={320}
                          height={320}
                          className="size-full object-cover"
                        />
                      )}
                      {item.status === "uploading" && (
                        <div className="absolute inset-x-3 bottom-3">
                          <Meter
                            label={`Uploading ${item.name}`}
                            value={item.progress * 100}
                          />
                        </div>
                      )}
                      {item.status === "error" && (
                        <p
                          role="status"
                          className="absolute inset-0 grid place-items-center bg-background/80 p-3 text-center text-xs text-destructive"
                        >
                          {item.error ?? "Upload failed."}
                        </p>
                      )}
                    </div>
                    <div className="grid gap-1 p-2">
                      <span className="truncate text-xs text-muted-foreground">
                        {index === 0 ? "Cover image" : `Image ${index + 1}`}
                        {item.status === "uploading" ? " · uploading" : ""}
                      </span>
                      <div className="flex flex-wrap items-center gap-1">
                        {index > 0 && item.status === "ready" && (
                          <Button
                            type="button"
                            variant="secondary"
                            aria-label={`Set image ${index + 1} as cover`}
                            className="min-h-11 px-2 text-xs"
                            onClick={() => gallery.move(index, 0)}
                          >
                            Set cover
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="ghost"
                          aria-label={`Move image ${index + 1} earlier`}
                          disabled={index === 0}
                          className="size-11 px-0"
                          onClick={() => gallery.move(index, index - 1)}
                        >
                          <ArrowUp size={15} aria-hidden="true" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          aria-label={`Move image ${index + 1} later`}
                          disabled={index === gallery.items.length - 1}
                          className="size-11 px-0"
                          onClick={() => gallery.move(index, index + 1)}
                        >
                          <ArrowDown size={15} aria-hidden="true" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          aria-label={`Remove image ${index + 1}`}
                          className="size-11 px-0"
                          onClick={() => gallery.remove(item.key)}
                        >
                          <X size={15} aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-6 border-t border-border pt-5">
              <h3 className="font-semibold">Video (optional)</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                One MP4, up to 50 MB and 60 seconds. It plays first on the
                product page; shoppers press play, nothing autoplays.
              </p>
              {videoSlot.items.map((item) => (
                <div key={item.key} className="mt-3 max-w-md space-y-2">
                  {item.src && (
                    <video
                      src={item.src}
                      controls
                      preload="metadata"
                      aria-label="Product video preview"
                      className="aspect-video w-full rounded-md bg-muted"
                    />
                  )}
                  {item.status === "uploading" && (
                    <Meter
                      label={`Uploading ${item.name}`}
                      value={item.progress * 100}
                    />
                  )}
                  <p className="truncate text-xs text-muted-foreground">
                    {item.name}
                    {item.status === "uploading"
                      ? ` · uploading ${Math.round(item.progress * 100)}%`
                      : ""}
                  </p>
                </div>
              ))}
              {videoSlot.error && (
                <p role="alert" className="mt-3 text-sm text-destructive">
                  {videoSlot.error}
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  asChild
                  variant="secondary"
                  className="cursor-pointer has-[:focus-visible]:border-ring has-[:focus-visible]:[box-shadow:var(--focus-ring)]"
                >
                  <label>
                    {videoSlot.items.length ? "Replace video" : "Add video"}
                    <input
                      name="video-upload"
                      type="file"
                      accept={acceptFor("PRODUCT_VIDEO")}
                      disabled={videoSlot.uploading}
                      onChange={onVideoChange}
                      className="sr-only"
                      aria-label="Add product video"
                    />
                  </label>
                </Button>
                {videoSlot.items.length > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => videoSlot.setItems([])}
                  >
                    Remove video
                  </Button>
                )}
              </div>
            </div>
          </section>

          <section id="options" className={sectionClass}>
            <h2 className="text-lg font-semibold">Options & variants</h2>
            <p className="mb-4 mt-1 text-sm text-muted-foreground">
              Add option values to generate every combination. You can edit SKU
              and inventory for each variant below.
            </p>
            <div className="grid gap-4">
              {options.map((option, index) => (
                <div
                  key={`option-${index}`}
                  className="rounded-md border border-border p-4"
                >
                  <div className="flex items-end gap-2">
                    <label className={`${fieldClass} flex-1`}>
                      Option name
                      <Input
                        className={inputClass}
                        value={option.name}
                        placeholder="e.g. Size…"
                        onChange={(event) =>
                          updateOptions(
                            options.map((item, row) =>
                              row === index
                                ? { ...item, name: event.target.value }
                                : item,
                            ),
                          )
                        }
                      />
                    </label>
                    <Button
                      type="button"
                      variant="ghost"
                      aria-label={`Remove option ${option.name || index + 1}`}
                      className="min-h-11"
                      onClick={() =>
                        updateOptions(options.filter((_, row) => row !== index))
                      }
                    >
                      Remove option
                    </Button>
                  </div>
                  <label className={`${fieldClass} mt-3`}>
                    Values
                    <Input
                      className={inputClass}
                      value={valueInputs[index] ?? ""}
                      placeholder={`Add a ${option.name || "option"} value…`}
                      aria-label={`Add value for ${option.name || `option ${index + 1}`}`}
                      onChange={(event) =>
                        setValueInputs((current) => ({
                          ...current,
                          [index]: event.target.value,
                        }))
                      }
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          updateOptionValue(index, valueInputs[index] ?? "");
                          setValueInputs((current) => ({
                            ...current,
                            [index]: "",
                          }));
                        }
                      }}
                    />
                  </label>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {option.values.map((value) => (
                      <span
                        key={value}
                        className="inline-flex min-h-11 items-center rounded-full border border-border pl-3 text-sm"
                      >
                        {value}
                        <IconButton
                          aria-label={`Remove ${value} from ${option.name}`}
                          className="size-11 rounded-full"
                          onClick={() =>
                            updateOptions(
                              options.map((item, row) =>
                                row === index
                                  ? {
                                      ...item,
                                      values: item.values.filter(
                                        (current) => current !== value,
                                      ),
                                    }
                                  : item,
                              ),
                            )
                          }
                        >
                          <X size={13} aria-hidden="true" />
                        </IconButton>
                      </span>
                    ))}
                    {!option.values.length && (
                      <span className="text-sm text-muted-foreground">
                        Type a value and press Enter.
                      </span>
                    )}
                  </div>
                </div>
              ))}
              <Button
                type="button"
                variant="secondary"
                className="min-h-11 w-fit"
                onClick={() =>
                  updateOptions([...options, { name: "", values: [] }])
                }
              >
                <Plus size={16} className="mr-2" aria-hidden="true" />
                Add option
              </Button>
            </div>
            <div className="mt-5 border-t border-border pt-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h3 className="font-semibold">Variant matrix</h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {variants.length} variant{variants.length === 1 ? "" : "s"}
                    {prices.length > 0 && (
                      <>
                        {" · "}
                        <MoneyText amount={prices[0]} size="small" />
                        {prices[0] !== prices[prices.length - 1] && (
                          <>
                            {" – "}
                            <MoneyText
                              amount={prices[prices.length - 1]}
                              size="small"
                            />
                          </>
                        )}
                      </>
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap items-end gap-2">
                  <label className={fieldClass}>
                    Apply price
                    <MoneyInput
                      aria-label="Bulk price"
                      value={bulkPrice}
                      onValueChange={setBulkPrice}
                    />
                  </label>
                  <label className={fieldClass}>
                    Apply stock
                    <Input
                      aria-label="Bulk stock"
                      className="min-h-11"
                      type="number"
                      min="0"
                      value={bulkStock}
                      onChange={(event) => setBulkStock(event.target.value)}
                    />
                  </label>
                  <Button
                    type="button"
                    variant="secondary"
                    className="min-h-11"
                    onClick={() =>
                      setVariants((current) =>
                        current.map((variant) => ({
                          ...variant,
                          ...(bulkPrice ? { price: bulkPrice } : {}),
                          ...(bulkStock !== ""
                            ? { stock: Number(bulkStock) }
                            : {}),
                        })),
                      )
                    }
                  >
                    Apply to all
                  </Button>
                </div>
              </div>
              {fieldError("variants") && (
                <p
                  id="variants-error"
                  className="mt-3 text-sm text-destructive"
                >
                  {fieldError("variants")}
                </p>
              )}
              <div className="mt-3 overflow-x-auto rounded-md border border-border">
                <table className="min-w-[860px] w-full text-left text-small">
                  <thead className="bg-muted">
                    <tr>
                      {[
                        "Options",
                        "SKU *",
                        "Price (VND) *",
                        "Compare at (VND)",
                        "Stock *",
                        "Weight (g) *",
                      ].map((heading) => (
                        <th scope="col" key={heading} className="p-3">
                          {heading}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {variants.map((variant, index) => (
                      <tr
                        key={
                          variant.id ??
                          `${Object.values(variant.options).join("-")}-${index}`
                        }
                        className="border-t border-border"
                      >
                        <th scope="row" className="max-w-40 p-3 font-medium">
                          {Object.entries(variant.options)
                            .map(([key, value]) => `${key}: ${value}`)
                            .join(" · ") || "Default variant"}
                        </th>
                        <td className="p-2">
                          <Input
                            aria-label={`SKU for variant ${index + 1}`}
                            aria-invalid={!!fieldError("variants")}
                            aria-describedby={
                              fieldError("variants")
                                ? "variants-error"
                                : undefined
                            }
                            className="min-h-11 font-mono text-caption"
                            value={variant.sku}
                            onChange={(event) =>
                              updateVariant(index, "sku", event.target.value)
                            }
                            onBlur={validateVariantsOnBlur}
                          />
                        </td>
                        <td className="p-2">
                          <MoneyInput
                            aria-label={`Price for variant ${index + 1}`}
                            aria-invalid={!!fieldError("variants")}
                            aria-describedby={
                              fieldError("variants")
                                ? "variants-error"
                                : undefined
                            }
                            value={variant.price}
                            onValueChange={(value) =>
                              updateVariant(index, "price", value)
                            }
                            onBlur={validateVariantsOnBlur}
                          />
                        </td>
                        <td className="p-2">
                          <MoneyInput
                            aria-label={`Compare at price for variant ${index + 1}`}
                            aria-invalid={compareAtTooLow(variant)}
                            aria-describedby={
                              compareAtTooLow(variant)
                                ? `compare-error-${index}`
                                : undefined
                            }
                            value={variant.compareAtPrice ?? ""}
                            onValueChange={(value) =>
                              updateVariant(index, "compareAtPrice", value)
                            }
                            onBlur={validateVariantsOnBlur}
                          />
                          {compareAtTooLow(variant) && (
                            <p
                              id={`compare-error-${index}`}
                              className="mt-1 text-xs text-destructive"
                            >
                              Must be above the price.
                            </p>
                          )}
                        </td>
                        <td className="p-2">
                          <Input
                            aria-label={`Stock for variant ${index + 1}`}
                            aria-invalid={!!fieldError("variants")}
                            aria-describedby={
                              fieldError("variants")
                                ? "variants-error"
                                : undefined
                            }
                            type="number"
                            min="0"
                            className="min-h-11"
                            value={variant.stock}
                            onChange={(event) =>
                              updateVariant(index, "stock", event.target.value)
                            }
                            onBlur={validateVariantsOnBlur}
                          />
                        </td>
                        <td className="p-2">
                          <Input
                            aria-label={`Weight for variant ${index + 1}`}
                            aria-invalid={!!fieldError("variants")}
                            aria-describedby={
                              fieldError("variants")
                                ? "variants-error"
                                : undefined
                            }
                            type="number"
                            min="1"
                            className="min-h-11"
                            value={variant.weightGrams}
                            onChange={(event) =>
                              updateVariant(
                                index,
                                "weightGrams",
                                event.target.value,
                              )
                            }
                            onBlur={validateVariantsOnBlur}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          <section id="shipping" className={sectionClass}>
            <h2 className="text-lg font-semibold">Shipping</h2>
            <p className="mb-4 mt-1 text-sm text-muted-foreground">
              Each variant has its own shipping weight. Add packed dimensions to
              improve shipping estimates.
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              {(["lengthCm", "widthCm", "heightCm"] as const).map(
                (dimension) => (
                  <label key={dimension} className={fieldClass}>
                    {dimension === "lengthCm"
                      ? "Length (cm)"
                      : dimension === "widthCm"
                        ? "Width (cm)"
                        : "Height (cm)"}
                    <Input
                      type="number"
                      min="0"
                      className="min-h-11"
                      inputMode="decimal"
                      value={dimensions[dimension] || ""}
                      placeholder="e.g. 20…"
                      onChange={(event) =>
                        setDimensions((current) => ({
                          ...current,
                          [dimension]: Number(event.target.value),
                        }))
                      }
                    />
                  </label>
                ),
              )}
            </div>
          </section>

          <section id="attributes" className={sectionClass}>
            <h2 className="text-lg font-semibold">Category attributes</h2>
            <p className="mb-4 mt-1 text-sm text-muted-foreground">
              These details help shoppers compare products in{" "}
              {selectedCategory?.name || "your chosen category"}.
            </p>
            {selectedCategory ? (
              <div className="grid gap-4 sm:grid-cols-2">
                {customFields.map((attributeName) => (
                  <label key={attributeName} className={fieldClass}>
                    {attributeName}
                    <Input
                      className={inputClass}
                      value={
                        attributes.find((item) => item.name === attributeName)
                          ?.value ?? ""
                      }
                      placeholder={`Enter ${attributeName.toLowerCase()}…`}
                      onChange={(event) =>
                        setAttributeValue(attributeName, event.target.value)
                      }
                    />
                  </label>
                ))}
                {!customFields.length && (
                  <p className="text-sm text-muted-foreground">
                    No category-specific attributes are configured.
                  </p>
                )}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Choose a category to see its attributes.
              </p>
            )}
          </section>
        </div>

        <ProductPreview
          product={preview}
          hasPrice={isAmount(first?.price)}
          checklist={checklist}
        />
      </div>

      <div className="sticky bottom-0 z-20 mt-6 border-t border-border bg-background py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="secondary"
              className="min-h-11"
              onClick={() => requestNavigation("/seller/products")}
            >
              Cancel
            </Button>
            {/* An untouched new product has nothing saved: say nothing until it is edited. */}
            {(product || isDirty || savedCount > 0 || save.isPending) && (
              <SaveStatus
                className="hidden sm:inline-flex"
                state={save.isPending ? "saving" : isDirty ? "dirty" : "saved"}
                savedKey={savedCount}
              />
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="submit"
              disabled={save.isPending || savingForReview || uploading}
              variant="secondary"
              className="min-h-11"
            >
              {save.isPending && !savingForReview ? "Saving…" : "Save draft"}
            </Button>
            <Button
              type="button"
              className="min-h-11"
              disabled={
                save.isPending ||
                submitReview.isPending ||
                uploading ||
                (product && !["DRAFT", "REJECTED"].includes(product.status))
              }
              onClick={() => void saveProduct(true)}
            >
              {savingForReview ? "Submitting…" : "Submit for review"}
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}
