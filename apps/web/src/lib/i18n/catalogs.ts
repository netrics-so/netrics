import {
  createNamespacedTranslator,
  type AtNamespace,
  type Catalog,
  type Locale,
  type MessageKey,
  type Namespace,
  type Translator,
} from "@netrics/domain";

import { de } from "@/messages/de";
import { en, type AppMessages, type WebMessages } from "@/messages/en";

export type { AppMessages, WebMessages };
export type WebNamespace = Namespace<WebMessages>;
export type WebTranslator<N extends WebNamespace> = Translator<
  MessageKey<AtNamespace<WebMessages, N>>
>;

/**
 * The web catalogs by locale (ADR 0016), as every page gets them: without
 * the gallery's strings (lib/i18n/gallery-catalogs.ts), which this module
 * never imports, so client code that translates does not ship them.
 */
export const WEB_CATALOGS: Readonly<Record<Locale, Catalog<AppMessages>>> = {
  en,
  de,
};

/** A catalog of the app, or of the app and the gallery. */
type AnyCatalog = Catalog<AppMessages> | Catalog<WebMessages>;

/**
 * A translator for one area of the web catalog ("account", "nav", …):
 * `messages` the request's language, `fallback` English, each with the
 * gallery's strings where the caller has them (the server, /gallery).
 */
export function webTranslator<N extends WebNamespace>(
  locale: Locale,
  namespace: N,
  messages: AnyCatalog = WEB_CATALOGS[locale],
  fallback: AnyCatalog = en,
): WebTranslator<N> {
  return createNamespacedTranslator<WebMessages, N>(
    {
      locale,
      messages: messages as Catalog<WebMessages>,
      fallback: fallback as Catalog<WebMessages>,
    },
    namespace,
  );
}
