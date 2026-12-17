import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { MoneyText } from "@/components/shared";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import type { ProductDetail, ProductWrite } from "../commerce/types";
import { request } from "../banking/client";
import { MoneyInput } from "./MoneyInput";
import { compareAtTooLow } from "./product-form-utils";
import { ErrorText } from "./common";

const load = (id: string) => request<ProductDetail>("/seller/products/" + id);

export function BulkProducts({
  ids,
  close,
}: {
  ids: string[];
  close: (saved: string[]) => void;
}) {
  const client = useQueryClient();
  const [price, setPrice] = useState(""),
    [stock, setStock] = useState("");
  const preview = useMutation({
    meta: { suppressSuccessToast: true },
    mutationFn: async () => {
      const products = [];
      for (const id of ids) {
        const p = await load(id);
        const variants = p.variants.map((v) => ({
          ...v,
          price: price || v.price,
          stock: stock === "" ? v.stock : Number(stock),
        }));
        if (variants.some(compareAtTooLow))
          throw Error("Price must be below the compare-at price for " + p.name);
        products.push({ p, variants });
      }
      return products;
    },
  });
  const save = useMutation({
    meta: { suppressSuccessToast: true },
    mutationFn: async () => {
      const results = [];
      for (const { p, variants } of preview.data ?? []) {
        try {
          const latest = await load(p.id);
          if (JSON.stringify(latest.variants) !== JSON.stringify(p.variants))
            throw Error("Variants changed. Preview again.");
          const data: ProductWrite = {
            name: latest.name,
            categorySlug: latest.category.slug,
            description: latest.description,
            images: latest.images.map((url) => ({ url })),
            attributes: latest.attributes,
            options: latest.options,
            shippingDimensions: latest.shippingDimensions,
            variants,
          };
          await request("/seller/products/" + p.id, {
            method: "PUT",
            body: JSON.stringify(data),
          });
          results.push({ id: p.id, name: p.name, error: "" });
        } catch (e) {
          results.push({
            id: p.id,
            name: p.name,
            error: e instanceof Error ? e.message : "Unable to save",
          });
        }
      }
      void client.invalidateQueries({ queryKey: ["commerce"] });
      return results;
    },
  });
  const busy = preview.isPending || save.isPending;
  function finish() {
    close(save.data?.filter((r) => !r.error).map((r) => r.id) ?? []);
  }
  const invalid =
    (!stock && !price) ||
    price === "0" ||
    price.length > 19 ||
    (stock !== "" &&
      (!/^\d+$/.test(stock) || !Number.isSafeInteger(Number(stock))));
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) finish();
      }}
    >
      <DialogContent className="max-h-[90dvh] space-y-4 overflow-y-auto">
        <DialogTitle className="text-h3 font-semibold">
          {save.data
            ? "Update results"
            : preview.data
              ? "Preview changes"
              : "Edit price and stock"}
        </DialogTitle>
        <DialogDescription className="text-sm text-muted-foreground">
          {ids.length} selected. Changes apply to every variant. Blank fields
          keep their current values.
        </DialogDescription>
        {save.data ? (
          <ul role="status">
            {save.data.map((r) => (
              <li key={r.id}>
                {r.name} · {r.error || "Saved"}
              </li>
            ))}
          </ul>
        ) : preview.data ? (
          <div className="space-y-4">
            {preview.data.map(({ p, variants }) => (
              <section key={p.id}>
                <h3 className="font-semibold">{p.name}</h3>
                {variants.map((v, i) => (
                  <div
                    key={v.id}
                    className="space-y-1 border-b border-border py-2 text-sm"
                  >
                    <p className="break-all font-mono">{v.sku}</p>
                    {price && (
                      <div className="flex flex-wrap justify-between gap-1">
                        Price{" "}
                        <span>
                          <MoneyText
                            amount={p.variants[i].price}
                            size="small"
                          />{" "}
                          to <MoneyText amount={v.price} size="small" />
                        </span>
                      </div>
                    )}
                    {stock !== "" && (
                      <div className="flex justify-between tabular-nums">
                        Stock{" "}
                        <span>
                          {p.variants[i].stock} to {v.stock}
                        </span>
                      </div>
                    )}
                  </div>
                ))}
              </section>
            ))}
          </div>
        ) : (
          <>
            <Field
              label="New price per variant"
              error={
                price === "0" || price.length > 19
                  ? "Enter a positive price up to 19 digits."
                  : undefined
              }
            >
              <MoneyInput
                value={price}
                onValueChange={setPrice}
                disabled={busy}
              />
            </Field>
            <Field label="New stock per variant">
              <Input
                inputMode="numeric"
                value={stock}
                onChange={(e) => setStock(e.target.value.replace(/\D/g, ""))}
                disabled={busy}
              />
            </Field>
          </>
        )}
        <ErrorText error={preview.error ?? save.error} />
        <div className="flex flex-wrap justify-end gap-2">
          {save.data ? (
            <Button onClick={finish}>Done</Button>
          ) : (
            <>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => (preview.data ? preview.reset() : finish())}
              >
                {preview.data ? "Back" : "Cancel"}
              </Button>
              <Button
                loading={busy}
                disabled={busy || invalid}
                onClick={() =>
                  preview.data ? save.mutate() : preview.mutate()
                }
              >
                {preview.data ? "Save changes" : "Preview"}
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
