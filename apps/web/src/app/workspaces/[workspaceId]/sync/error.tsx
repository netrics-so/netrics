"use client";

import { DataRouteError } from "@/components/data-area/route-states";

/** Sync health could not load: what failed, Try again, the reference. */
export default function SyncHealthError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <DataRouteError reset={reset} digest={error.digest} />;
}
