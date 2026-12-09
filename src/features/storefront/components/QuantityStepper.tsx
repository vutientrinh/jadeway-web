import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import { IconButton } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { clamp } from "../lib";

/** Quantity between `min` (default 1) and `max` (stock). Typed values are clamped on blur/Enter. */
export function QuantityStepper({
  id,
  label = "Quantity",
  value,
  max,
  min = 1,
  disabled = false,
  onChange,
}: {
  id: string;
  label?: string;
  value: number;
  max: number;
  min?: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const upper = Math.max(min, max);
  const lowered = label.charAt(0).toLowerCase() + label.slice(1);
  const commit = () => {
    if (draft === null) return;
    setDraft(null);
    const parsed = Number.parseInt(draft, 10);
    const next = Number.isNaN(parsed) ? value : clamp(parsed, min, upper);
    if (next !== value) onChange(next);
  };
  const step = (delta: number) => {
    setDraft(null);
    onChange(clamp(value + delta, min, upper));
  };
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex items-center gap-1"
    >
      <IconButton
        variant="secondary"
        aria-label={`Decrease ${lowered}`}
        disabled={disabled || value <= min}
        onClick={() => step(-1)}
      >
        <Minus size={16} aria-hidden="true" />
      </IconButton>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <Input
        id={id}
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="off"
        disabled={disabled}
        value={draft ?? String(value)}
        aria-describedby={`${id}-hint`}
        onChange={(e) => setDraft(e.target.value.replace(/\D/g, ""))}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commit();
          }
        }}
        className="w-14 px-1 text-center tabular-nums"
      />
      <span id={`${id}-hint`} className="sr-only">
        From {min} to {upper}
      </span>
      <IconButton
        variant="secondary"
        aria-label={`Increase ${lowered}`}
        disabled={disabled || value >= upper}
        onClick={() => step(1)}
      >
        <Plus size={16} aria-hidden="true" />
      </IconButton>
    </div>
  );
}
