"use client";

import { RouteError } from "@/components/page/route-states";

/**
 * An entry page (sign in, create account, `/`, …) that could not render,
 * such as `/` when the API fails while it reads the person's workspaces:
 * the error state in the entry frame's block ((entry)/layout.tsx stays),
 * its title the page's one `h1`, with "Try again". Next's `retry` reads
 * the page's server components again (no form is sent again); `reset`
 * alone would show the failure again. The pages that read the setup
 * status show their own error state first (EntryUnavailable).
 *
 * It catches the pages of `(entry)` only, never a dashboard surface
 * (route-boundaries.test.ts).
 */
export default function EntryError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  retry: () => void;
}) {
  return <RouteError retry={retry} digest={error.digest} />;
}
