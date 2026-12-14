"use client";

import { RouteError } from "@/components/page/route-states";

/**
 * The Custom APIs pages could not load: what failed, Try again, the
 * reference. Next's `retry` fetches the page's server components again
 * (its data comes from the API there); `reset` alone would show the
 * failure again.
 */
export default function CustomApisError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  retry: () => void;
}) {
  return <RouteError retry={retry} digest={error.digest} />;
}
