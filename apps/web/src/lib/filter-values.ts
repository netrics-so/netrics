import {
  formatDataDate,
  type DashboardDataFilter,
  type DashboardFilterMapping,
} from "@netrics/domain";

/*
 * Small helpers for a shared filter's values, for the Build area's scope
 * fields (components/build/use-filter-values.ts). The Studio's filter
 * input (components/studio/shared-filters.tsx) keeps its own copies of
 * these two until stage 5 rebuilds it; then it imports them from here.
 */

/**
 * Whether a mapping's values can have display names to look up: a model
 * dimension's can (its label field); a table field's values are their own
 * labels.
 */
export function hasValueLabels(mapping: DashboardFilterMapping): boolean {
  return "modelId" in mapping;
}

/**
 * A filter value as shown: days and timestamps in the locale's format (a
 * timestamp in the viewer's zone), anything else as it is.
 */
export function filterValueText(
  filter: Pick<DashboardDataFilter, "type">,
  value: unknown,
  locale: string,
  timeZone: string,
): string {
  return formatDataDate(value, filter.type, locale, timeZone) ?? String(value);
}
