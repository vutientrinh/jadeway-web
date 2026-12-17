import { useFinance } from "./finance/api";
import { ImagePlus } from "lucide-react";
import { Textarea } from "../../components/ui/textarea";
import { useState, type FormEvent, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { PageHeader } from "../../components/layout/Page";
import { ConfirmDialog, ErrorState, FormField } from "../../components/shared";
import { TableSkeleton } from "../../components/TableSkeleton";
import { Button } from "../../components/ui/button";
import { Card } from "../../components/ui/card";
import { Input } from "../../components/ui/input";
import { Switch } from "../../components/ui/switch";
import { useSaveSellerSettings, useSellerSettings } from "../commerce/api";
import type { SellerSettings } from "../commerce/types";
import { ErrorText } from "./common";
import { Meter } from "../../components/ui/meter";
import { UPLOAD_LIMITS, acceptFor, uploadFile } from "../../lib/uploads";
import { useUnsavedGuard } from "./useUnsavedGuard";

const DESCRIPTION_MAX = 1000;
type TextKey =
  "shopName" | "description" | "location" | "contactPhone" | "contactEmail";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="grid gap-4 p-5">
      <h2 className="font-semibold">{title}</h2>
      {children}
    </Card>
  );
}

/** Logo / banner upload with preview and progress (docs/product/api/uploads.md). */
function ImageField({
  label,
  purpose,
  value,
  onChange,
}: {
  label: string;
  purpose: "SHOP_LOGO" | "SHOP_BANNER";
  value?: string;
  /** `uploadId` is set for a fresh pick; `url` is then only a local preview. */
  onChange: (change: { url: string; uploadId?: string }) => void;
}) {
  const [error, setError] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const name = label.toLowerCase();
  const pick = async (file: File) => {
    setError("");
    setProgress(0);
    try {
      const result = await uploadFile(purpose, file, setProgress);
      onChange({ url: result.previewUrl, uploadId: result.uploadId });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setProgress(null);
    }
  };
  return (
    <div className="grid gap-2">
      <p className="text-sm font-medium">{label}</p>
      <div className="flex flex-wrap items-center gap-3">
        {value ? (
          <img
            src={value}
            alt={`Current ${name}`}
            className="h-16 max-w-48 rounded-md border border-border object-cover"
          />
        ) : (
          <span className="grid size-16 place-items-center rounded-md bg-muted text-muted-foreground">
            <ImagePlus size={20} aria-hidden="true" />
          </span>
        )}
        <Button
          asChild
          variant="secondary"
          className="cursor-pointer has-[:focus-visible]:border-ring has-[:focus-visible]:[box-shadow:var(--focus-ring)]"
        >
          <label>
            {value ? `Replace ${name}` : `Upload ${name}`}
            <input
              type="file"
              accept={acceptFor(purpose)}
              disabled={progress !== null}
              aria-label={`${value ? "Replace" : "Upload"} ${name} file`}
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void pick(file);
                e.target.value = "";
              }}
            />
          </label>
        </Button>
        {value && (
          <Button
            variant="ghost"
            className="min-h-11"
            aria-label={`Remove ${name}`}
            onClick={() => onChange({ url: "" })}
          >
            Remove
          </Button>
        )}
        {progress !== null && (
          <Meter
            className="max-w-40"
            label={`Uploading ${name}`}
            value={progress * 100}
          />
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        {UPLOAD_LIMITS[purpose].message}
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

function PayoutAccount() {
  const q = useFinance();
  const bank = q.data?.bankAccount;
  return (
    <Section title="Payout account">
      {q.isError ? (
        <ErrorState retry={() => void q.refetch()} />
      ) : !q.data ? (
        <p role="status">Loading account…</p>
      ) : bank ? (
        <div className="space-y-1">
          <p>
            {bank.bankName}{" "}
            <span className="font-mono">{bank.accountNumberMasked}</span>
          </p>
          <p>{bank.accountHolder}</p>
          <p className="text-sm text-muted-foreground">
            Changing this account requires verification.
          </p>
        </div>
      ) : (
        <p>No verified account on file.</p>
      )}
    </Section>
  );
}
function SettingsForm({ initial }: { initial: SellerSettings }) {
  const navigate = useNavigate();
  const [value, setValue] = useState(initial);
  const [saved, setSaved] = useState(() => JSON.stringify(initial));
  const [leaving, setLeaving] = useState<string>();
  const save = useSaveSellerSettings();
  const dirty = JSON.stringify(value) !== saved;
  useUnsavedGuard(dirty && !save.isPending, setLeaving);
  const update = (key: keyof SellerSettings, v: string) =>
    setValue((prev) => ({ ...prev, [key]: v }));
  const textField = (key: TextKey, label: string, type = "text") => (
    <FormField id={`settings-${key}`} label={label} required>
      <Input
        type={type}
        required
        className="min-h-11"
        value={value[key] ?? ""}
        onChange={(e) => update(key, e.target.value)}
      />
    </FormField>
  );
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    // A fresh upload goes by reference; its local preview URL is not part of the write.
    const payload: SellerSettings = {
      ...value,
      ...(value.logo ? { logoUrl: undefined } : {}),
      ...(value.banner ? { bannerUrl: undefined } : {}),
    };
    save.mutate(payload, {
      onSuccess: (result) => {
        setValue(result);
        setSaved(JSON.stringify(result));
      },
    });
  };
  return (
    <form className="grid gap-5" onSubmit={onSubmit}>
      <Section title="Profile">
        {textField("shopName", "Shop name")}
        <FormField
          id="settings-description"
          label="Description"
          required
          counter={{
            value: (value.description ?? "").length,
            max: DESCRIPTION_MAX,
          }}
        >
          <Textarea
            required
            maxLength={DESCRIPTION_MAX}
            value={value.description ?? ""}
            onChange={(e) => update("description", e.target.value)}
          />
        </FormField>
        {textField("location", "Location")}
      </Section>
      <Section title="Contact">
        {textField("contactPhone", "Contact phone", "tel")}
        {textField("contactEmail", "Contact email", "email")}
      </Section>
      <Section title="Branding">
        <ImageField
          label="Logo"
          purpose="SHOP_LOGO"
          value={value.logoUrl}
          onChange={({ url, uploadId }) =>
            setValue((prev) => ({
              ...prev,
              logoUrl: url,
              logo: uploadId ? { uploadId } : undefined,
            }))
          }
        />
        <ImageField
          label="Banner"
          purpose="SHOP_BANNER"
          value={value.bannerUrl}
          onChange={({ url, uploadId }) =>
            setValue((prev) => ({
              ...prev,
              bannerUrl: url,
              banner: uploadId ? { uploadId } : undefined,
            }))
          }
        />
      </Section>
      <Section title="Notifications">
        {(
          [
            ["newOrder", "New orders"],
            ["lowStock", "Low stock"],
            ["payout", "Payouts"],
          ] as const
        ).map(([key, label]) => (
          <div
            key={key}
            className="flex min-h-11 items-center justify-between gap-3 text-sm"
          >
            <span id={`notify-${key}`}>{label}</span>
            <Switch
              // 24 px track + 10 px on each side = a 44 px target
              className="before:-inset-2.5"
              aria-labelledby={`notify-${key}`}
              checked={value.notifications[key]}
              onCheckedChange={(checked) =>
                setValue((prev) => ({
                  ...prev,
                  notifications: { ...prev.notifications, [key]: checked },
                }))
              }
            />
          </div>
        ))}
      </Section>
      <ErrorText error={save.error} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-sm text-muted-foreground" role="status">
          {dirty ? "Unsaved changes" : "All changes saved"}
        </span>
        <Button type="submit" className="min-h-11" disabled={save.isPending}>
          {save.isPending ? "Saving…" : "Save settings"}
        </Button>
      </div>
      <ConfirmDialog
        open={leaving !== undefined}
        onOpenChange={(open) => {
          if (!open) setLeaving(undefined);
        }}
        title="Discard unsaved changes?"
        description="Your shop settings have changes that are not saved."
        confirmLabel="Leave without saving"
        destructive
        onConfirm={() => {
          if (leaving !== undefined) navigate(leaving);
        }}
      />
    </form>
  );
}

export function Settings() {
  const q = useSellerSettings();
  return (
    <>
      <PageHeader
        title="Shop settings"
        description="What shoppers see about your shop, and what we notify you about."
      />
      {q.isError ? (
        <ErrorState retry={() => void q.refetch()} />
      ) : !q.data ? (
        <TableSkeleton rows={6} columns={1} label="Loading shop settings" />
      ) : (
        <div className="grid gap-5">
          <PayoutAccount />
          <SettingsForm initial={q.data} />
        </div>
      )}
    </>
  );
}
