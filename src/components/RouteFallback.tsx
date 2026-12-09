import { Logo } from "./brand/Logo";
import { Page } from "./layout/Page";

/**
 * What shows while a lazy route or the saved session loads: the brand header and a page-shaped
 * skeleton on the themed background, so the first second looks like the app, not bare text.
 * The shimmer is the shared `skeleton` class (off under reduced motion).
 */
export function RouteFallback({ label = "Loading" }: { label?: string }) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className="min-h-screen bg-background"
    >
      <div aria-hidden="true">
        <div className="border-b border-border bg-card">
          <Page width="wide" className="flex h-16 items-center justify-between">
            <Logo />
            <div className="skeleton h-9 w-40 rounded-full" />
          </Page>
        </div>
        <Page width="wide" className="space-y-6 py-8">
          <div className="skeleton h-8 w-1/3 rounded-sm" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="skeleton h-40 rounded-lg" />
            ))}
          </div>
          <div className="skeleton h-48 rounded-lg" />
        </Page>
      </div>
      <span className="sr-only">{label}…</span>
    </div>
  );
}
