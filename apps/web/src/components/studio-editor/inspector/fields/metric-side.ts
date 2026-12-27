"use client";

import { useT } from "@/lib/i18n/client";

import type { MetricSide } from "./metric-binding";

/**
 * Where a compare widget's side is ("Top", "Bottom"), for a retry that is
 * in sight on both sides at once; undefined for a single metric.
 */
export function useSidePlace(side: MetricSide | undefined): string | undefined {
  const compare = useT("studio.fields.compare");
  return side === "numerator"
    ? compare("top")
    : side === "denominator"
      ? compare("bottom")
      : undefined;
}
