"use client";

import { useLayoutEffect } from "react";

import { endNoticeSession } from "@/lib/notify/notify-provider";

/**
 * Notices do not outlive the signed-in session (spec "Notices outside the
 * shell"): the provider is the root layout's and keeps its notices across
 * client-side navigation. A visitor on an entry page or a site page (the
 * entry layout, the site frame, the public status page) whom the request
 * found signed out (no session cookie, or the API answered 401) does not
 * see a notice of a session that ended (it expired, and the next page
 * was sent to sign in; signing out ends them itself: lib/use-sign-out).
 * The request's session decides, not the page's path. A signed-in
 * person's notices stay, and so do they when the request could not tell
 * (the API unreachable: `unknown`). Draws nothing.
 */
export function SignedOutVisit({
  session,
}: {
  session: "signed-in" | "signed-out" | "unknown";
}): null {
  const signedOut = session === "signed-out";
  useLayoutEffect(() => {
    if (signedOut) endNoticeSession();
  }, [signedOut]);
  return null;
}
