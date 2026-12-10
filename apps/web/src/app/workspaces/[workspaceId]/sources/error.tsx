"use client";

import { DataRouteError } from "@/components/data-area/route-states";

/**
 * The Connected list could not load: what failed, Try again, the
 * reference. Next's `retry` fetches the page's server components again
 * (its data comes from the API there); `reset` alone would show the
 * failure again.
 */
export default function SourcesError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  retry: () => void;
}) {
  return <DataRouteError retry={retry} digest={error.digest} />;
}
