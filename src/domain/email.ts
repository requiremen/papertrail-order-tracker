/**
 * Emails arrive with stray spaces and mixed case ("Mei.Tanaka@Example.com ").
 * We store the normalised form and normalise again on every lookup, so
 * comparisons are effectively case-insensitive.
 *
 * Strictly, the part before "@" may be case-sensitive (RFC 5321), but no real
 * mail provider treats it that way, and a customer typing "Mei" vs "mei" should
 * still find their order.
 */
export function normaliseEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function emailsMatch(a: string, b: string): boolean {
  return normaliseEmail(a) === normaliseEmail(b);
}
