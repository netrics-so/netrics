import { safeNextPath } from "./next-path";

/*
 * The address a request asked for, for the server components that need
 * it and cannot read it themselves (a layout knows no path): the sign-in
 * redirect's `next` (requireSession) and "Try again" of a page that could
 * not check the session (#1500). The proxy sets the header on every
 * request from the request's own URL, replacing any value a client sent.
 */

export const REQUEST_PATH_HEADER = "x-netrics-path";

/**
 * The value the proxy passes on: the path and the query, without Next's
 * own `_rsc` (a client navigation's cache key, no part of the address).
 */
export function requestPathValue(url: {
  pathname: string;
  searchParams: URLSearchParams;
}): string {
  const query = new URLSearchParams(url.searchParams);
  query.delete("_rsc");
  const search = query.toString();
  return search ? `${url.pathname}?${search}` : url.pathname;
}

/**
 * The address of this request (path and query), or null when there is
 * none or it is not a page of this origin (safeNextPath decides, as for
 * every `next`).
 */
export function requestPath(headers: Pick<Headers, "get">): string | null {
  return safeNextPath(headers.get(REQUEST_PATH_HEADER));
}

/**
 * The path alone of this request's address, as the proxy named it, or
 * null without one: what decides the surface (a wall screen or not),
 * whatever its query holds. Never a `next` or a link (requestPath is).
 */
export function requestPathname(headers: Pick<Headers, "get">): string | null {
  const value = headers.get(REQUEST_PATH_HEADER);
  if (!value?.startsWith("/")) return null;
  return value.split(/[?#]/)[0] ?? null;
}
