import { NextResponse, type NextRequest } from "next/server";

import {
  canonicalHostConfig,
  canonicalHostRedirect,
} from "@/lib/canonical-host";
import { galleryRequestHeaders } from "@/lib/gallery-request";
import { pairingHostConfig, pairingHostRedirect } from "@/lib/pairing-host";
import { REQUEST_PATH_HEADER, requestPathValue } from "@/lib/request-path";

/**
 * Runs before every route. Requests on the hosted pairing domain
 * (NETRICS_PAIRING_HOST) go to the approval page on NETRICS_APP_ORIGIN;
 * requests on any other host than the app origin's go to the same path
 * there (lib/canonical-host has the exemptions); all others pass through,
 * with the gallery's ?theme and ?locale as request headers on /gallery
 * and those headers removed everywhere else (lib/gallery-request), and
 * always with the request's own address (path and query) as a request
 * header, replacing any value a client sent (lib/request-path: the
 * sign-in redirect's `next`, "Try again" of an unreachable API).
 * The Host header is used as received: the web app trusts no
 * forwarded-host header.
 */
export function proxy(request: NextRequest) {
  const host = request.headers.get("host");
  const pairing = pairingHostRedirect(
    pairingHostConfig(process.env),
    host,
    request.nextUrl,
  );
  if (pairing) {
    // 302, not permanent: codes are single-use and the target may change.
    const response = NextResponse.redirect(pairing, 302);
    response.headers.set("cache-control", "no-store");
    return response;
  }
  const canonical = canonicalHostRedirect(
    canonicalHostConfig(process.env),
    host,
    request.nextUrl,
  );
  if (canonical) {
    // 308 keeps the method and body; no-store keeps a wrong
    // NETRICS_APP_ORIGIN from sticking in browsers once it is fixed.
    const response = NextResponse.redirect(canonical, 308);
    response.headers.set("cache-control", "no-store");
    return response;
  }
  const headers =
    galleryRequestHeaders(request.headers, request.nextUrl) ??
    new Headers(request.headers);
  headers.set(REQUEST_PATH_HEADER, requestPathValue(request.nextUrl));
  return NextResponse.next({ request: { headers } });
}
