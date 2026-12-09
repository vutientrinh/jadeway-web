import { useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import { Command } from "cmdk";
import { Check, ChevronsUpDown } from "lucide-react";
import { cn } from "../lib/utils";
import { menuItem, menuPanel } from "./menu-styles";
import { useThemeScope } from "./useThemeScope";
import { fieldBase, fieldHeights } from "./ui/field-styles";
export function SearchCombobox({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}) {
  const [open, setOpen] = useState(false);
  const scopeRef = useThemeScope();
  const selected = options.find((option) => option.value === value);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          role="combobox"
          aria-label={label}
          aria-expanded={open}
          className={cn(
            fieldBase,
            fieldHeights.md,
            "mt-1 flex items-center justify-between gap-2 text-left text-sm aria-expanded:border-ring aria-expanded:[box-shadow:var(--shadow-xs),var(--focus-ring)]",
          )}
        >
          <span className="truncate">
            {selected?.label ??
              (value
                ? "Unavailable selection"
                : `Select ${label.toLowerCase()}`)}
          </span>
          <ChevronsUpDown size={16} />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={8}
          className={cn(menuPanel, "w-[min(90vw,400px)] p-2")}
          data-menu-panel
          ref={scopeRef}
        >
          <Command label={`Search ${label}`}>
            <Command.Input
              autoFocus
              placeholder={`Search ${label.toLowerCase()}`}
              className={cn(fieldBase, fieldHeights.md, "text-sm")}
            />
            <Command.List className="max-h-60 overflow-auto py-1">
              <Command.Empty className="p-3 text-sm text-muted-foreground">
                No results found.
              </Command.Empty>
              {options.map((option) => (
                <Command.Item
                  key={option.value}
                  value={option.label}
                  onSelect={() => {
                    onChange(option.value);
                    setOpen(false);
                  }}
                  className={cn(menuItem, "data-[selected=true]:bg-muted")}
                >
                  <span className="min-w-0 flex-1 truncate">
                    {option.label}
                  </span>
                  {value === option.value && (
                    <Check
                      size={16}
                      aria-hidden="true"
                      className="!text-foreground"
                    />
                  )}
                </Command.Item>
              ))}
            </Command.List>
          </Command>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
