/**
 * The library's routes the auth bridge refuses from outside (milestone 18,
 * address confirmation): resend, verify and change of address. The server
 * calls the library for them only from inside (`auth.api.*`); the web app
 * uses the API's own routes. Every spelling of these paths is closed, so no
 * other spelling reaches the library.
 */
export const CLOSED_AUTH_PATHS = [
  "/send-verification-email",
  "/verify-email",
  "/change-email",
] as const;

const AUTH_BASE = "/api/auth";
/** More rounds than this of percent-encoding are refused outright. */
const MAX_DECODE_ROUNDS = 4;

/** Percent-decodes until nothing changes; null when a round fails. */
function decodeFully(path: string): string | null {
  let current = path;
  for (let round = 0; round < MAX_DECODE_ROUNDS; round += 1) {
    let next: string;
    try {
      next = decodeURIComponent(current);
    } catch {
      return null;
    }
    if (next === current) {
      return current;
    }
    current = next;
  }
  return null;
}

/** Resolves `.` and `..` segments the way a URL parser would. */
function resolveDots(segments: string[]): string[] {
  const out: string[] = [];
  for (const segment of segments) {
    if (segment === ".") {
      continue;
    }
    if (segment === "..") {
      out.pop();
      continue;
    }
    out.push(segment);
  }
  return out;
}

/**
 * True when `pathname` (a request path, without its query) below
 * /api/auth is one of the closed paths or lies under one, after
 * percent-decoding (a path that does not decode is closed), lower-casing,
 * collapsing repeated slashes and dropping a trailing slash. A path that
 * after that no longer lies below /api/auth is closed too: the library
 * would never serve it, and nothing is gained by passing it on.
 */
export function isClosedAuthPath(pathname: string): boolean {
  const decoded = decodeFully(pathname.split("?", 1)[0] ?? "");
  if (decoded === null) {
    return true;
  }
  // An encoded "?" or "#" ends the path once decoded.
  const path = decoded.split(/[?#]/, 1)[0] ?? "";
  const segments = resolveDots(
    path
      .toLowerCase()
      .replaceAll("\\", "/")
      .split("/")
      .filter((segment) => segment.length > 0),
  );
  const normalized = `/${segments.join("/")}`;
  if (normalized !== AUTH_BASE && !normalized.startsWith(`${AUTH_BASE}/`)) {
    return true;
  }
  const below = normalized.slice(AUTH_BASE.length);
  return CLOSED_AUTH_PATHS.some(
    (closed) => below === closed || below.startsWith(`${closed}/`),
  );
}
