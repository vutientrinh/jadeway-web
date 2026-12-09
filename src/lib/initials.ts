/** Up to two initials for an avatar ("Nguyen Minh An" -> "NM"); falls back to `fallback`. */
export function initials(name: string, fallback = "U"): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || fallback
  );
}
