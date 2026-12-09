import { Button } from "../../../components/ui/button";
import type { Variant } from "../../commerce/types";
import {
  isOptionValueAvailable,
  selectOptionValue,
  type ProductOption,
  type VariantSelection,
} from "../lib";

/**
 * One radio group per option. Values with no in-stock variant (given the options chosen
 * before it) are disabled; choosing a value drops later choices that become impossible.
 */
export function VariantPicker({
  options,
  variants,
  value,
  onChange,
  idPrefix = "variant",
}: {
  options: ProductOption[];
  variants: Variant[];
  value: VariantSelection;
  onChange: (next: VariantSelection) => void;
  idPrefix?: string;
}) {
  return (
    <div className="space-y-4">
      {options.map((option) => (
        <fieldset key={option.name}>
          <legend className="mb-2 text-sm">
            <span className="text-muted-foreground">{option.name}:</span>{" "}
            <span className="font-medium">
              {value[option.name] ?? "Choose one"}
            </span>
          </legend>
          <div
            role="radiogroup"
            aria-label={option.name}
            className="flex flex-wrap gap-2"
          >
            {option.values.map((optionValue) => {
              const available = isOptionValueAvailable(
                variants,
                options,
                value,
                option.name,
                optionValue,
              );
              const checked = value[option.name] === optionValue;
              const id = `${idPrefix}-${option.name}-${optionValue}`.replace(
                /\s+/g,
                "-",
              );
              return (
                <Button
                  key={optionValue}
                  id={id}
                  role="radio"
                  variant="secondary"
                  aria-checked={checked}
                  aria-label={
                    available ? optionValue : `${optionValue}, sold out`
                  }
                  disabled={!available}
                  onClick={() =>
                    onChange(
                      selectOptionValue(
                        variants,
                        options,
                        value,
                        option.name,
                        optionValue,
                      ),
                    )
                  }
                  className={`min-w-11 ${
                    checked
                      ? "border-primary bg-primary-soft font-medium text-primary"
                      : ""
                  } ${available ? "" : "line-through"}`}
                >
                  {optionValue}
                </Button>
              );
            })}
          </div>
        </fieldset>
      ))}
    </div>
  );
}
