import { localizedProviderFailure, type Locale } from "@netrics/domain";

/**
 * A provider's or the server's words for a member: the catalog's text
 * for a known reason (by code, or by its exact recorded English, #378,
 * #795), else the words as they came, then `english` in a page that is
 * not English, so the caller marks them `lang="en"`. The one rule for
 * both a failed run's reason (sync-run-parts) and a panel's failed
 * request (load-error-banner).
 */
export function providerText(
  failure: { code?: string | null | undefined; message: string },
  locale: Locale,
): { text: string; english: boolean } {
  const translated = localizedProviderFailure(
    { code: failure.code ?? null, message: failure.message },
    locale,
  );
  return {
    text: translated ?? failure.message,
    english: translated === null && locale !== "en",
  };
}
