import type { To } from "react-router-dom";
import { SegmentedControl } from "./ui/segmented-control";

export interface QueueTab {
  key: string;
  label: string;
  /** Number shown in the pill; omit while loading. */
  count?: number;
  /** Link target (URL state). Without it the tab is a button calling `onSelect`. */
  to?: To;
  /** Word for the count in the accessible name, e.g. "order" → "All (3 orders)". */
  noun?: string;
}

/**
 * Status queue on top of `SegmentedControl` (nav mode). The selected tab is a raised pill with a
 * tinted count (not colour alone) and `aria-current`; the strip scrolls sideways on narrow screens.
 */
export function QueueTabs({
  tabs,
  activeKey,
  onSelect,
  label,
  noun = "item",
}: {
  tabs: QueueTab[];
  activeKey: string;
  onSelect?: (key: string) => void;
  label: string;
  noun?: string;
}) {
  return (
    <SegmentedControl
      mode="nav"
      label={label}
      value={activeKey}
      onValueChange={onSelect}
      segments={tabs.map((t) => {
        const word = t.noun ?? noun;
        return {
          value: t.key,
          label: t.label,
          count: t.count,
          to: t.to,
          accessibleName:
            t.count === undefined
              ? undefined
              : `${t.label} (${t.count} ${t.count === 1 ? word : `${word}s`})`,
        };
      })}
    />
  );
}
