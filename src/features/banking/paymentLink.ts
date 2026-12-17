export const validAmount = (value: string) => /^[1-9]\d{0,18}$/.test(value);
export function paymentLink(payload: string) {
  return (
    window.location.origin +
    "/wallet/send?" +
    new URLSearchParams({ pay: payload })
  );
}
export function parsePayment(input: string) {
  if (input.length > 2400) return null;
  try {
    const raw = input.startsWith("PAYMENT:")
      ? input
      : new URL(input).searchParams.get("pay");
    if (!raw || (raw !== input && paymentLink(raw) !== input)) return null;
    const match =
      /^PAYMENT:([\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12})(?:\|amount=([1-9]\d{0,18}))?(?:\|note=([^|]+))?$/.exec(
        raw,
      );
    if (!match) return null;
    const encoded = match[3] ?? "";
    const note = decodeURIComponent(encoded);
    if (
      note.length > 120 ||
      note.trim() !== note ||
      /\p{Cc}|\p{Cf}/u.test(note) ||
      encodeURIComponent(note) !== encoded
    )
      return null;
    return { recipient: match[1], amount: match[2] ?? "", note };
  } catch {
    return null;
  }
}
