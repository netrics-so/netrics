"use client";

import { RouteError } from "@/components/page/route-states";

/**
 * A page outside a workspace (account, status, the pairing page) that
 * could not render: what failed, "Try again", the reference, inside the
 * site frame ((site)/layout.tsx stays). Next's `retry` reads the page's
 * server components again; `reset` alone would show the failure again.
 *
 * It catches the pages of `(site)` only: the kiosk lives in `(screen)`,
 * TV mode and the Studio under a workspace (spec "Not found and errors
 * outside the shell"; route-boundaries.test.ts).
 */
export default function SiteError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  retry: () => void;
}) {
  return <RouteError retry={retry} digest={error.digest} />;
}
