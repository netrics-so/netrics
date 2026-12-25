"use client";

import {
  formatDataDate,
  type DashboardDataFilter,
  type DashboardFilterMapping,
} from "@netrics/domain";

/*
 * The copies of two filter value helpers (web UI redesign, stage 5, Task
 * 18): the filter bar and the Filters tab are rebuilt in
 * components/filters/ and import them from lib/filter-values.ts; these
 * copies stay with this file until stage 6 removes the duplicate.
 */

/**
 * Whether a mapping's values can have display names to look up: a model
 * dimension's can (its label field); a table field's values are their own
 * labels (#947 review), so the chosen values need no lookups.
 */
export function hasValueLabels(mapping: DashboardFilterMapping): boolean {
  return "modelId" in mapping;
}

/**
 * A filter value as shown: days and timestamps in the locale's format; a
 * timestamp in the viewer's zone (#749), a day as it is.
 */
export function filterValueText(
  filter: Pick<DashboardDataFilter, "type">,
  value: unknown,
  locale: string,
  timeZone: string,
): string {
  return formatDataDate(value, filter.type, locale, timeZone) ?? String(value);
}
