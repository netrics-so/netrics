/**
 * The origin a `next` value is resolved against: never fetched, only
 * used to read the value as a browser will.
 */
const PROBE = "http://next-path.invalid";

/** Whether `value` holds a C0 control or DEL (and a space, with `space`). */
function hasControl(value: string, space: boolean): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f || (space && code === 0x20)) return true;
  }
  return false;
}

/**
 * Accepts only a path of this origin for the redirect after sign-in, so a
 * crafted `?next=` cannot send anyone to another site. The value must
 * start with one `/` (not `//`), hold no backslash, no control character
 * and no whitespace (as given, and none of the controls once
 * percent-decoded either, nor a decoded `//` or backslash at its start),
 * and resolve, as a browser resolves it, to this origin with a path that
 * starts with one `/`. API routes (`/api/…`) are not pages and are
 * refused. Returns the resolved path, query and hash (normalised: dot
 * segments resolved, non-ASCII percent-encoded), or null.
 */
export function safeNextPath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (!value.startsWith("/") || value.startsWith("//")) return null;
  if (value.includes("\\") || hasControl(value, true)) return null;
  // A malformed escape ("100%") decodes to nothing new: the URL parser
  // keeps it as it is, so the value itself is what is checked.
  let decoded = value;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    // Keep the value as given.
  }
  if (
    hasControl(decoded, false) ||
    decoded.includes("\\") ||
    decoded.startsWith("//")
  )
    return null;
  let url: URL;
  try {
    url = new URL(value, PROBE);
  } catch {
    return null;
  }
  if (url.origin !== PROBE) return null;
  const { pathname } = url;
  if (!pathname.startsWith("/") || pathname.startsWith("//")) return null;
  if (pathname === "/api" || pathname.startsWith("/api/")) return null;
  return `${pathname}${url.search}${url.hash}`;
}
