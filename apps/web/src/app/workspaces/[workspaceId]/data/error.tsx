"use client";

import { RouteError } from "@/components/page/route-states";

/**
 * Data & measures could not load: what failed, Try again, the reference.
 * Next's `retry` fetches the page's server components again (its lists
 * come from the API there); `reset` alone would show the failure again.
 */
export default function DataError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  retry: () => void;
}) {
  return <RouteError retry={retry} digest={error.digest} />;
}
