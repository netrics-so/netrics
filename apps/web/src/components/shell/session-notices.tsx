"use client";

import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef } from "react";

import {
  forgotPasswordHref,
  loginHref,
  resetPasswordHref,
  setupHref,
  signupHref,
} from "@/lib/entry-links";
import { endNoticeSession } from "@/lib/notify/notify-provider";

/**
 * The entry pages of a person who is signed out. Not `/confirm-email`:
 * the link is opened signed in too, often in the browser that shows the
 * step, whose notices ("Sent again to …") belong to the session.
 */
const SIGNED_OUT_PATHS: readonly string[] = [
  loginHref(),
  signupHref(),
  setupHref(),
  forgotPasswordHref(),
  resetPasswordHref(),
];

/** Whether a path is one of the signed-out entry pages. */
export function isSignedOutPath(pathname: string): boolean {
  return SIGNED_OUT_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );
}

/**
 * Notices do not outlive the signed-in session (spec "Notices outside the
 * shell"): the provider is the root layout's and keeps its notices across
 * client-side navigation, so arriving on a signed-out entry page from
 * anywhere else (signing out, a session that expired and was sent to sign
 * in by the server) ends the session's notices before the page paints.
 * Signing out calls endNoticeSession itself as well (lib/use-sign-out,
 * the invitation's "Sign out"). Rendered once by the root layout; draws
 * nothing.
 */
export function SessionNotices(): null {
  const pathname = usePathname() ?? "";
  const before = useRef<string | null>(null);
  useLayoutEffect(() => {
    const previous = before.current;
    before.current = pathname;
    if (previous === null || previous === pathname) return;
    if (isSignedOutPath(pathname) && !isSignedOutPath(previous)) {
      endNoticeSession();
    }
  }, [pathname]);
  return null;
}

/**
 * A visitor on a site page (the site frame, the public status page):
 * a notice of a session that ended without passing a signed-out entry
 * page (it expired, and the next page was opened from the app) is not
 * shown to someone the request found signed out (no session cookie, or
 * the API answered 401). A signed-in person's notices stay across the
 * site pages, and so do they when the request could not tell (the API
 * unreachable: `unknown`). Rendered by SiteFrame; draws nothing.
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
