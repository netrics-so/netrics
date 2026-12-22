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
 * Server-side session check: asks the API's better-auth handler with the
 * incoming request's forwarded headers (cookie verbatim, Accept-Language).
 * Returns null when there is no valid session.
 */
export async function getSessionUser(
  forwarded: Headers,
): Promise<SessionUser | null> {
  try {
    const response = await apiFetch("/api/auth/get-session", {
      headers: forwarded,
    });
    if (!response.ok) {
      return null;
    }
    const parsed = getSessionResponseSchema.safeParse(
      await response.json().catch(() => null),
    );
    return parsed.success && parsed.data ? parsed.data.user : null;
  } catch {
    return null;
  }
}

/**
 * Guard for authenticated pages: redirects to /login when there is no valid
 * session, otherwise returns the headers to forward on /v1 fetches (cookie
 * and Accept-Language, #770) and the session user. Once per request (React
 * `cache`): a layout, its page and the page's metadata share one check and
 * one `forwarded`, so reads keyed by it are shared too.
 */
export const requireSession = cache(async function requireSession(): Promise<{
  forwarded: Headers;
  user: SessionUser;
}> {
  const forwarded = forwardedHeaders(await headers());
  const user = await getSessionUser(forwarded);
  if (!user) {
    redirect(loginHref());
  }
  return { forwarded, user };
});
