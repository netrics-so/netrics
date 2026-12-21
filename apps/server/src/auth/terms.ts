import { termsAcceptedValue, type Terms } from "@netrics/contracts";

/**
 * Whether a sign-up's `x-netrics-terms-accepted` header accepts exactly the
 * installation's terms and privacy policy: the value `termsAcceptedValue`
 * writes, compared byte for byte. No trimming, no other order, no folding of
 * case: a page that showed other or older addresses is refused. Pure; the
 * header never reaches a query or a log.
 */
export function termsAccepted(
  terms: Terms,
  header: string | null | undefined,
): boolean {
  return typeof header === "string" && header === termsAcceptedValue(terms);
}
