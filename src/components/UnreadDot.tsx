/** Unread marker for notification rows: vertically centered, with a soft halo. Decorative; pair with sr-only text. */
export function UnreadDot({ unread }: { unread: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`size-2.5 shrink-0 self-center rounded-full ${unread ? "bg-primary ring-4 ring-primary/25" : "bg-transparent"}`}
    />
  );
}
