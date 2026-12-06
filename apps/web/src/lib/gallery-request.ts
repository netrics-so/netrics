import { isLocale, type Locale } from "@netrics/domain";

/*
 * The component gallery (/gallery, ADR 0033) is checked in every theme and
 * language without cookies or a session: `?theme=light|dark` and
 * `?locale=en|de` decide them for that one request. The root layout cannot
 * read the query, so the proxy turns it into these request headers, which
 * the layout (theme) and getLocale (language) read. Only on /gallery: the
 * proxy drops the headers from every other request, so a client cannot
 * send them itself.
 */

export const GALLERY_THEME_HEADER = "x-netrics-gallery-theme";
export const GALLERY_LOCALE_HEADER = "x-netrics-gallery-locale";

export type GalleryTheme = "light" | "dark";

const THEMES: readonly string[] = ["light", "dark"] satisfies GalleryTheme[];

function asTheme(value: string | null): GalleryTheme | null {
  return value !== null && THEMES.includes(value)
    ? (value as GalleryTheme)
    : null;
}

function asLocale(value: string | null): Locale | null {
  return isLocale(value) ? value : null;
}

/** Whether a path is the gallery or below it. */
export function isGalleryPath(pathname: string): boolean {
  return pathname === "/gallery" || pathname.startsWith("/gallery/");
}

/**
 * The request headers the proxy passes on, or null when they stay as they
 * are: the override headers are removed from every request and, on the
 * gallery, set from the query when its values are known ones.
 */
export function galleryRequestHeaders(
  headers: Headers,
  url: { pathname: string; searchParams: URLSearchParams },
): Headers | null {
  const theme = isGalleryPath(url.pathname)
    ? asTheme(url.searchParams.get("theme"))
    : null;
  const locale = isGalleryPath(url.pathname)
    ? asLocale(url.searchParams.get("locale"))
    : null;
  const sent =
    headers.has(GALLERY_THEME_HEADER) || headers.has(GALLERY_LOCALE_HEADER);
  if (!theme && !locale && !sent) {
    return null;
  }
  const next = new Headers(headers);
  next.delete(GALLERY_THEME_HEADER);
  next.delete(GALLERY_LOCALE_HEADER);
  if (theme) next.set(GALLERY_THEME_HEADER, theme);
  if (locale) next.set(GALLERY_LOCALE_HEADER, locale);
  return next;
}

/** The theme the gallery's query forces on this request, if any. */
export function forcedTheme(
  headers: Pick<Headers, "get">,
): GalleryTheme | null {
  return asTheme(headers.get(GALLERY_THEME_HEADER));
}

/** The language the gallery's query forces on this request, if any. */
export function forcedLocale(headers: Pick<Headers, "get">): Locale | null {
  return asLocale(headers.get(GALLERY_LOCALE_HEADER));
}
