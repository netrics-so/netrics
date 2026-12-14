"use client";

import { RouteError } from "@/components/page/route-states";

/**
 * Add source could not load (its connectors, or the connection it was
 * opened for): what failed, Try again, the reference. Next's `retry`
 * fetches the page's server components again; `reset` alone would show
 * the failure again.
 */
export default function AddSourceError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  retry: () => void;
}) {
  return <RouteError retry={retry} digest={error.digest} />;
}
