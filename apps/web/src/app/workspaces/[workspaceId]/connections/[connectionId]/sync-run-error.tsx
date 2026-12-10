"use client";

import type { SyncRun } from "@netrics/contracts";

import {
  errorContent,
  useErrorParts,
} from "@/components/data-area/sync-run-parts";

/**
 * A failed run's error (#781): what went wrong in the viewer's language,
 * then the provider's own words, which are English (marked `lang="en"`),
 * unless the run has a reason code the catalog knows (a refused key,
 * #795; runs recorded before codes are found by their exact text, #378).
 * A rate limit says all there is in its class. "—" for a run without an
 * error. The words come from the runs tables' shared helpers
 * (`components/data-area/sync-run-parts`).
 */
export function SyncRunError({
  run,
}: {
  run: Pick<SyncRun, "errorClass" | "errorMessage"> &
    Partial<Pick<SyncRun, "errorCode">>;
}) {
  const parts = useErrorParts()(run);
  return <>{errorContent(parts)}</>;
}
