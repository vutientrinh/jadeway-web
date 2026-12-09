import { useCallback } from "react";

/**
 * Floating panels are portalled to `body`, so they would take the page theme instead of the theme of
 * the control that opened them (e.g. a light preview panel inside a dark page). Pass the returned
 * callback as (part of) the `ref` of the Radix popover content: it finds the trigger through
 * `aria-controls` and copies the trigger's nearest `.light` / `.dark` scope onto the panel.
 */
export function applyThemeScope(panel: HTMLElement) {
  if (!panel.id) return;
  const trigger = document.querySelector(
    `[aria-controls="${CSS.escape(panel.id)}"]`,
  );
  const scope = trigger?.closest(".light, .dark");
  if (!scope) return;
  panel.classList.remove("light", "dark");
  panel.classList.add(scope.classList.contains("dark") ? "dark" : "light");
}

export function useThemeScope() {
  return useCallback((node: HTMLElement | null) => {
    if (node) applyThemeScope(node);
  }, []);
}
