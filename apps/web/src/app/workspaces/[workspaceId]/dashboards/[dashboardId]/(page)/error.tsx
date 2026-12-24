"use client";

import { RouteError } from "@/components/page/route-states";

/**
 * The dashboard could not load: what failed, Try again, the reference.
 * Next's `retry` fetches the page's server components again (its data
 * comes from the API there); `reset` alone would show the failure again.
 * A widget's own failure stays inside its card. In `(page)`, so it is this
 * page's alone: TV mode and the Studio have their own (`tv/`, `studio/`).
 */
export default function DashboardError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  retry: () => void;
}) {
  return <RouteError retry={retry} digest={error.digest} />;
}
