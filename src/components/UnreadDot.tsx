/** Unread marker for notification rows: vertically centered. Decorative; pair with sr-only text. */
export function UnreadDot({ unread }: { unread: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`size-2.5 shrink-0 self-center rounded-full ${unread ? "bg-primary" : "bg-transparent"}`}
    />
  );
}
