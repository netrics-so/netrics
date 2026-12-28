"use client";

import { Button } from "@netrics/ui/components/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@netrics/ui/components/popover";
import { ScrollRow } from "@netrics/ui/components/scroll-row";
import { Toolbar } from "@netrics/ui/components/toolbar";
import { Truncate } from "@netrics/ui/components/truncate";
import type { NativeAttributes } from "@netrics/ui/lib/native";
import { BREAKPOINTS } from "@netrics/ui/lib/breakpoints";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
  type ReactNode,
} from "react";

import type {
  DashboardDataFilter,
  DashboardFilterValue,
} from "@netrics/domain";

import { GuardedFlyout } from "@/components/guarded-flyout";
import type { FilterValuesFrom } from "@/lib/dashboard-data-api";
import {
  filterValueKey,
  useFilterValues,
} from "@/components/build/use-filter-values";
import { filterValueText, hasValueLabels } from "@/lib/filter-values";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import { useLocale, useT } from "@/lib/i18n/client";
import { useViewerTimeZone } from "@/lib/viewer-time-zone";

import { FilterValueInput } from "./filter-value-input";

/*
 * The shared filter bar of the dashboard page and the Studio (spec "The
 * filter bar", #1302): chrome on
 * the package, in the admin tokens, light and dark.
 *
 * - From 720 px a Toolbar "Filters" flush with the content edge: per
 *   filter a secondary Button with its label and value ("Region: All",
 *   "Region: 3 values", cut with Truncate), opening a Popover with the
 *   filter's FilterValueInput and Done; at the end a ghost "Reset
 *   filters" while a value is set. One row: more filters than fit scroll
 *   sideways, with the Tabs' edge fade.
 * - Below 720 px one secondary Button "Filters" with the count of set
 *   filters, opening a Flyout (a bottom sheet there) with every filter as
 *   a field, "Reset filters" and "Done".
 *
 * The values are preview values: they change what the page shows, not
 * what is saved. A filter without a preview value shows its default
 * selection. When the filters change (another one added, one removed, a
 * mapping changed: the Studio's Filters tab, or the page's refresh
 * bringing a change saved elsewhere) the preview values reset (#56).
 */

type T = WebTranslator<"filterBar">;

const WIDE = `(min-width: ${BREAKPOINTS.phone}px)`;

/**
 * Whether the bar's buttons are the form shown (from 720 px): below, CSS
 * hides them and the sheet's fields name the values, so the buttons read
 * no labels there. Unknown until the page runs (no reads on the server);
 * where the browser cannot tell, the buttons are shown.
 */
function useBarShown(): boolean {
  return useSyncExternalStore(
    (changed) => {
      const media = window.matchMedia?.(WIDE);
      media?.addEventListener("change", changed);
      return () => media?.removeEventListener("change", changed);
    },
    () => window.matchMedia?.(WIDE).matches ?? true,
    () => false,
  );
}

/**
 * The filter bar's line for a filter: "Region: All", "Region: EU",
 * "Region: 3 values", "Day: Jan 1, 2026 – …". `format` writes a value
 * (the bar: dates in the locale, a timestamp in the viewer's zone, #619,
 * #749).
 */
export function filterSummary(
  filter: DashboardDataFilter,
  value: DashboardFilterValue | undefined,
  t: T,
  format: (raw: unknown) => string = String,
): string {
  const edge = (raw: unknown) =>
    raw === null || raw === undefined ? t("open") : format(raw);
  const shown = !value
    ? t("all")
    : value.kind === "range"
      ? value.from == null && value.to == null
        ? t("all")
        : t("range", { from: edge(value.from), to: edge(value.to) })
      : value.values.length === 0
        ? t("all")
        : // One value is named ("Region: EU"), more are counted.
          value.values.length === 1 && value.values[0] !== null
          ? format(value.values[0])
          : t("count", { count: value.values.length });
  return t("summary", { name: filter.name, value: shown });
}

/** Whether a value limits anything ("All" does not). */
function restricts(value: DashboardFilterValue | undefined): boolean {
  if (!value) return false;
  return value.kind === "values"
    ? value.values.length > 0
    : value.from != null || value.to != null;
}

export function DashboardFilterBar({
  workspaceId,
  filters,
  values,
  onValuesChange,
  valuesFrom,
  ...native
}: {
  workspaceId: string;
  filters: readonly DashboardDataFilter[];
  values: Record<string, DashboardFilterValue>;
  onValuesChange(values: Record<string, DashboardFilterValue>): void;
  /**
   * Where a values filter's values are read: the dashboard page passes
   * `{ dashboardId }` (the saved filter, what viewers may read), the
   * Studio the versions the draft's tables are pinned at.
   */
  valuesFrom?: Omit<FilterValuesFrom, "filterId">;
} & NativeAttributes): ReactElement | null {
  const t = useT("filterBar");
  const [sheetOpen, setSheetOpen] = useState(false);
  // Each reset also drops what was typed and is no value (a range's
  // text), which the values alone would not show when they stay the same.
  const [resets, setResets] = useState(0);
  const sheetButton = useRef<HTMLButtonElement>(null);

  // A change of the filters (not of their values) resets the preview.
  const key = JSON.stringify(filters);
  const seen = useRef(key);
  const hasValues = Object.keys(values).length > 0;
  useEffect(() => {
    if (seen.current === key) return;
    seen.current = key;
    if (hasValues) onValuesChange({});
  }, [key, hasValues, onValuesChange]);

  if (filters.length === 0) return null;

  const shown = (filter: DashboardDataFilter) =>
    Object.hasOwn(values, filter.id)
      ? values[filter.id]!
      : (filter.defaultValue ?? null);
  const change = (
    filter: DashboardDataFilter,
    value: DashboardFilterValue | undefined,
  ) => {
    const { [filter.id]: _previous, ...rest } = values;
    onValuesChange(
      value === undefined ? rest : { ...rest, [filter.id]: value },
    );
  };
  const reset = () => {
    setResets((count) => count + 1);
    onValuesChange({});
  };
  const set = filters.filter((filter) => restricts(shown(filter))).length;
  // A value is set: a filter shows other than its default selection.
  const anySet = filters.some(
    (filter) =>
      Object.hasOwn(values, filter.id) &&
      JSON.stringify(values[filter.id] ?? null) !==
        JSON.stringify(filter.defaultValue ?? null),
  );
  const input = (filter: DashboardDataFilter) => (
    <FilterValueInput
      workspaceId={workspaceId}
      filter={filter}
      label={filter.name}
      value={shown(filter)}
      onChange={(value) => change(filter, value)}
      resets={resets}
      {...(filter.fixedValue ? { description: t("fixedScope") } : {})}
      {...(valuesFrom ? { valuesFrom } : {})}
    />
  );

  return (
    <div {...native} data-testid="dashboard-filters" className="min-w-0">
      {/* Both forms are rendered and CSS shows one at 720 px, so the
          first paint is already the right one on every screen. */}
      <Toolbar
        label={t("label")}
        filters={
          <>
            <ScrollRow className="max-phone:hidden">
              {filters.map((filter) => (
                <FilterButton
                  key={filter.id + JSON.stringify(filter.mappings[0] ?? null)}
                  workspaceId={workspaceId}
                  filter={filter}
                  value={shown(filter)}
                  valuesFrom={valuesFrom}
                >
                  {input(filter)}
                </FilterButton>
              ))}
            </ScrollRow>
            <Button
              ref={sheetButton}
              variant="secondary"
              size="small"
              icon="filter"
              aria-haspopup="dialog"
              className="phone:hidden"
              onClick={() => setSheetOpen(true)}
            >
              {set > 0 ? t("filtersSet", { count: set }) : t("filters")}
            </Button>
          </>
        }
        {...(anySet
          ? {
              actions: (
                <Button
                  variant="ghost"
                  size="small"
                  className="max-phone:hidden"
                  onClick={reset}
                >
                  {t("reset")}
                </Button>
              ),
            }
          : {})}
      />
      <GuardedFlyout
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        title={t("filters")}
        description={t("sheetDescription")}
        closeLabel={t("close")}
        returnFocusTo={sheetButton}
        {...(anySet
          ? {
              footerStart: (
                <Button variant="ghost" onClick={reset}>
                  {t("reset")}
                </Button>
              ),
            }
          : {})}
        footer={
          <Button onClick={() => setSheetOpen(false)}>{t("done")}</Button>
        }
      >
        <div className="flex min-w-0 flex-col gap-4">
          {filters.map((filter) => (
            <div
              key={filter.id + JSON.stringify(filter.mappings[0] ?? null)}
              className="flex min-w-0 flex-col gap-1.5"
            >
              {input(filter)}
            </div>
          ))}
        </div>
      </GuardedFlyout>
    </div>
  );
}

/**
 * A filter's Button and its Popover with the value and Done. One chosen
 * value of a model dimension is named by its label (looked up once);
 * a table field's value is its own label.
 */
function FilterButton({
  workspaceId,
  filter,
  value,
  valuesFrom,
  children,
}: {
  workspaceId: string;
  filter: DashboardDataFilter;
  value: DashboardFilterValue;
  valuesFrom: Omit<FilterValuesFrom, "filterId"> | undefined;
  children: ReactNode;
}) {
  const t = useT("filterBar");
  const locale = useLocale();
  const timeZone = useViewerTimeZone();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const one =
    value?.kind === "values" &&
    value.values.length === 1 &&
    value.values[0] !== null
      ? filterValueKey(value.values[0])
      : null;
  const mapping = filter.mappings[0];
  // Read once per chosen value, and only while the button is the form
  // shown: on a phone it is hidden and its label would cost a read.
  const shown = useBarShown();
  const labels = useFilterValues(workspaceId, filter, valuesFrom ?? {}, {
    chosen: one === null ? [] : [one],
    enabled:
      shown && one !== null && mapping !== undefined && hasValueLabels(mapping),
  });
  const summary = filterSummary(filter, value, t, (raw) =>
    one !== null && filterValueKey(raw) === one
      ? (labels.labelOf(one) ?? filterValueText(filter, raw, locale, timeZone))
      : filterValueText(filter, raw, locale, timeZone),
  );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            ref={trigger}
            variant="secondary"
            size="small"
            className="max-w-64 shrink-0"
          >
            <Truncate>{summary}</Truncate>
          </Button>
        }
      />
      <PopoverContent align="start" aria-label={filter.name}>
        {children}
        <div className="flex justify-end">
          <Button
            variant="secondary"
            size="small"
            onClick={() => {
              setOpen(false);
              trigger.current?.focus();
            }}
          >
            {t("done")}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
