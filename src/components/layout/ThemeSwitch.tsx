import { Monitor, Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { applyTheme, getTheme, type Theme } from "../../app/theme";
import { cn } from "../../lib/utils";
import { PopoverPanel } from "../PopoverPanel";

const options: { value: Theme; label: string; Icon: typeof Sun }[] = [
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
  { value: "system", label: "System", Icon: Monitor },
];

export function ThemeSwitch({
  className = "",
  variant = "popover",
}: {
  className?: string;
  variant?: "popover" | "inline";
}) {
  const [theme, setTheme] = useState<Theme>(getTheme);

  useEffect(() => {
    const refresh = () => setTheme(getTheme());
    window.addEventListener("payment-theme-change", refresh);
    return () => window.removeEventListener("payment-theme-change", refresh);
  }, []);

  if (variant === "inline")
    return (
      <div
        role="radiogroup"
        aria-label="Theme"
        className={`flex gap-1 ${className}`.trim()}
      >
        {options.map(({ value, label, Icon }) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={theme === value}
            aria-label={label}
            onClick={() => {
              setTheme(value);
              applyTheme(value);
            }}
            className="grid size-11 place-items-center rounded-md text-muted-foreground hover:bg-muted aria-checked:bg-muted aria-checked:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <Icon size={18} aria-hidden="true" />
          </button>
        ))}
      </div>
    );

  return (
    <PopoverPanel
      label="Theme"
      className="min-w-36 p-1"
      trigger={
        <button
          type="button"
          aria-label={`Theme: ${theme}. Change theme`}
          className={cn(
            "grid size-11 shrink-0 cursor-pointer place-items-center rounded-md hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
            className,
          )}
        >
          <span aria-hidden="true" className="relative size-[18px]">
            {options.map(({ value, Icon }) => (
              <Icon
                key={value}
                size={18}
                className={`absolute inset-0 transition-opacity duration-[120ms] motion-reduce:transition-none ${theme === value ? "opacity-100" : "opacity-0"}`}
              />
            ))}
          </span>
        </button>
      }
    >
      {options.map(({ value, label, Icon }) => (
        <button
          key={value}
          type="button"
          aria-pressed={theme === value}
          onClick={() => {
            setTheme(value);
            applyTheme(value);
          }}
          className="flex min-h-11 w-full items-center gap-3 rounded-sm px-3 text-left text-sm hover:bg-muted aria-pressed:bg-muted focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
        >
          <Icon size={16} aria-hidden="true" />
          {label}
        </button>
      ))}
    </PopoverPanel>
  );
}
