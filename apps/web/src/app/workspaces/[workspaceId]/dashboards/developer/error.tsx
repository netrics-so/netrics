"use client";

import { RouteError } from "@/components/page/route-states";

/**
 * A template's page could not load: what failed, Try again, the
 * reference. Beside `[dashboardId]`, never above it (TV mode and the
 * Studio keep their own boundaries). Next's `retry` fetches the page's
 * server components again.
 */
export default function TemplatePageError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  retry: () => void;
}) {
  return <RouteError retry={retry} digest={error.digest} />;
}
