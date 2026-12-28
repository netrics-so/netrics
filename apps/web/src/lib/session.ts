import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { z } from "zod";

import { apiFetch, forwardedHeaders } from "./api-fetch";
import { loginHref } from "./entry-links";

const getSessionResponseSchema = z
  .object({
    user: z.object({
      id: z.string().min(1),
      email: z.string().min(1),
      name: z.string(),
    }),
  })
  .nullable();

export interface SessionUser {
  id: string;
  email: string;
  name: string;
}

/**
 * What the API's better-auth handler says of the incoming request's
 * session (its forwarded headers: the cookie verbatim, Accept-Language):
 *
 * - `signed-in`, with the user;
 * - `signed-out`: the API answered and there is no valid session (401,
 *   or no session in its answer, or one it could not have meant);
 * - `unknown`: the API could not be asked (no connection, a timeout),
 *   failed (5xx) or refused for another reason (429, 403): nobody can
 *   tell, and it never counts as signed out.
 */
export async function readSession(
  forwarded: Headers,
): Promise<
  | { state: "signed-in"; user: SessionUser }
  | { state: "signed-out"; user: null }
  | { state: "unknown"; user: null }
> {
  let response: Response;
  try {
    response = await apiFetch("/api/auth/get-session", {
      headers: forwarded,
    });
  } catch {
    return { state: "unknown", user: null };
  }
  if (response.status === 401) return { state: "signed-out", user: null };
  if (!response.ok) return { state: "unknown", user: null };
  const parsed = getSessionResponseSchema.safeParse(
    await response.json().catch(() => null),
  );
  return parsed.success && parsed.data
    ? { state: "signed-in", user: parsed.data.user }
    : { state: "signed-out", user: null };
}

/**
 * The signed-in user, or null when there is none or nobody can tell (the
 * entry pages, which say an unreachable API with their own state).
 */
export async function getSessionUser(
  forwarded: Headers,
): Promise<SessionUser | null> {
  return (await readSession(forwarded)).user;
}

/**
 * Guard for authenticated pages: redirects to /login when the API says
 * there is no valid session, otherwise returns the headers to forward on
 * /v1 fetches (cookie and Accept-Language, #770) and the session user.
 * When the API cannot be asked (`unknown`) it throws instead: the page's
 * error state (or the last boundary's, with "Reload") shows on the same
 * address, and the cookie stays, so a reload once the API is back goes
 * on where the person was; nobody is sent to sign in by an outage
 * (#1500). Once per request (React `cache`): a layout, its page and the
 * page's metadata share one check and one `forwarded`, so reads keyed by
 * it are shared too.
 */
export const requireSession = cache(async function requireSession(): Promise<{
  forwarded: Headers;
  user: SessionUser;
}> {
  const forwarded = forwardedHeaders(await headers());
  const session = await readSession(forwarded);
  if (session.state === "unknown")
    throw new Error(
      "The session could not be checked: the API cannot be reached.",
    );
  if (session.state === "signed-out") {
    redirect(loginHref());
  }
  return { forwarded, user: session.user };
});
