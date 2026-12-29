import { headers } from "next/headers";
import { cache } from "react";

import type { Locale } from "@netrics/domain";

import {
  webTranslator,
  type WebNamespace,
  type WebTranslator,
} from "./catalogs";
import { GALLERY_CATALOGS } from "./gallery-catalogs";
import { instanceDefaultLocale, requestLocale } from "./locale";
import { getCurrentMe } from "@/lib/current-user";
import { forcedLocale } from "@/lib/gallery-request";

/**
 * The current request's language (cached per request). The gallery's
 * ?locale comes first (lib/gallery-request; the proxy sets it on /gallery
 * only).
 */
export const getLocale = cache(async (): Promise<Locale> => {
  const forced = forcedLocale(await headers());
  if (forced) {
    return forced;
  }
  const [me, requestHeaders] = await Promise.all([getCurrentMe(), headers()]);
  return requestLocale({
    userLocale: me?.user.locale,
    instanceDefault: instanceDefaultLocale(),
    acceptLanguage: requestHeaders.get("accept-language"),
  });
});

/**
 * A translator for server components: `const t = await getT("account")`.
 * The server has every string, the gallery's too (no page ships them).
 */
export async function getT<N extends WebNamespace>(
  namespace: N,
): Promise<WebTranslator<N>> {
  const locale = await getLocale();
  return webTranslator(
    locale,
    namespace,
    GALLERY_CATALOGS[locale],
    GALLERY_CATALOGS.en,
  );
}
