import { headers } from "next/headers";
import { cache } from "react";

import type { MeResponse } from "@netrics/contracts";

import { getMe } from "./api";
import { forwardedHeaders, forwardsCookie } from "./api-fetch";

/**
 * Who is asking, as far as this request can tell: signed in (with the
 * person), signed out (no session cookie, or the API answered 401), or
 * unknown (the API could not be asked: an outage, a timeout).
 */
export type CurrentSession =
  | { state: "signed-in"; me: MeResponse }
  | { state: "signed-out"; me: null }
  | { state: "unknown"; me: null };

/**
 * The session of this request; one /v1/me call per request however many
 * components ask (the site frame, the language, the page). Requests
 * without a session cookie skip the call.
 */
export const getCurrentSession = cache(async (): Promise<CurrentSession> => {
  const forwarded = forwardedHeaders(await headers());
  if (!forwardsCookie(forwarded, "better-auth.session_token")) {
    return { state: "signed-out", me: null };
  }
  try {
    const me = await getMe(forwarded);
    return me ? { state: "signed-in", me } : { state: "signed-out", me: null };
  } catch {
    // The page itself reports an unreachable API; the frame and the
    // language fall back instead of failing the whole layout.
    return { state: "unknown", me: null };
  }
});

/** The signed-in user and memberships for this request, or null. */
export const getCurrentMe = cache(
  async (): Promise<MeResponse | null> => (await getCurrentSession()).me,
);
