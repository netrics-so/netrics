"use client";

import { Button } from "@netrics/ui/components/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@netrics/ui/components/popover";
import { fadeEdges } from "@netrics/ui/components/tabs";
import { Toolbar } from "@netrics/ui/components/toolbar";
import { Truncate } from "@netrics/ui/components/truncate";
import { BREAKPOINTS } from "@netrics/ui/lib/breakpoints";
import type { NativeAttributes } from "@netrics/ui/lib/native";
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
import { filterValueText } from "@/lib/filter-values";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import { useLocale, useT } from "@/lib/i18n/client";
import { useViewerTimeZone } from "@/lib/viewer-time-zone";

import { FilterValueInput } from "./filter-value-input";

/*
 * The shared filter bar of the dashboard page and the Studio (web UI
 * redesign, stage 5, Task 18; spec "The filter bar", #1302): chrome on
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

/**
 * The filter bar's line for a filter: "Region: All", "Region: 3 values",
 * "Day: Jan 1, 2026 – …". `format` writes a range's ends (the bar: in
 * the locale's dates, a timestamp in the viewer's zone, #619, #749).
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

const PHONE = `(min-width: ${BREAKPOINTS.phone}px)`;

function subscribeWidth(change: () => void) {
  const query = window.matchMedia(PHONE);
  query.addEventListener("change", change);
  return () => query.removeEventListener("change", change);
}

/** Whether the window is at least 720 px wide (the server assumes so). */
function useFromPhone(): boolean {
  return useSyncExternalStore(
    subscribeWidth,
    () => window.matchMedia(PHONE).matches,
    () => true,
  );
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
  const locale = useLocale();
  const timeZone = useViewerTimeZone();
  const wide = useFromPhone();
  const [sheetOpen, setSheetOpen] = useState(false);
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
  const reset = () => onValuesChange({});
  const set = filters.filter((filter) => restricts(shown(filter))).length;
  const input = (filter: DashboardDataFilter) => (
    <FilterValueInput
      workspaceId={workspaceId}
      filter={filter}
      label={filter.name}
      value={shown(filter)}
      onChange={(value) => change(filter, value)}
      {...(valuesFrom ? { valuesFrom } : {})}
    />
  );

  return (
    <div {...native} data-testid="dashboard-filters" className="min-w-0">
      <Toolbar
        label={t("label")}
        filters={
          wide ? (
            <ScrollRow>
              {filters.map((filter) => (
                <FilterButton
                  key={filter.id + JSON.stringify(filter.mappings[0] ?? null)}
                  summary={filterSummary(filter, shown(filter), t, (raw) =>
                    filterValueText(filter, raw, locale, timeZone),
                  )}
                  name={filter.name}
                  fixedScope={Boolean(filter.fixedValue)}
                >
                  {input(filter)}
                </FilterButton>
              ))}
            </ScrollRow>
          ) : (
            <Button
              ref={sheetButton}
              variant="secondary"
              size="small"
              icon="filter"
              aria-haspopup="dialog"
              onClick={() => setSheetOpen(true)}
            >
              {set > 0 ? t("filtersSet", { count: set }) : t("filters")}
            </Button>
          )
        }
        {...(wide && hasValues
          ? {
              actions: (
                <Button variant="ghost" size="small" onClick={reset}>
                  {t("reset")}
                </Button>
              ),
            }
          : {})}
      />
      {wide ? null : (
        <GuardedFlyout
          open={sheetOpen}
          onOpenChange={setSheetOpen}
          title={t("filters")}
          description={t("sheetDescription")}
          closeLabel={t("close")}
          returnFocusTo={sheetButton}
          {...(hasValues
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
                {filter.fixedValue ? (
                  <p className="m-0 text-[13px] leading-5 text-ink-muted">
                    {t("fixedScope")}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        </GuardedFlyout>
      )}
    </div>
  );
}

/** A filter's Button and its Popover with the value and Done. */
function FilterButton({
  summary,
  name,
  fixedScope,
  children,
}: {
  summary: string;
  name: string;
  fixedScope: boolean;
  children: ReactNode;
}) {
  const t = useT("filterBar");
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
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
      <PopoverContent align="start" aria-label={name}>
        {children}
        {fixedScope ? (
          <p className="m-0 text-[13px] leading-5 text-ink-muted">
            {t("fixedScope")}
          </p>
        ) : null}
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

/**
 * The filters' Buttons in one row: more than fit scroll sideways, with a
 * fade on each edge that hides more (the Tabs' `fadeEdges`).
 */
function ScrollRow({ children }: { children: ReactNode }) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = row.current;
    if (!list) return;
    const update = () => {
      const { start, end } = fadeEdges(list);
      list.toggleAttribute("data-fade-start", start);
      list.toggleAttribute("data-fade-end", end);
    };
    update();
    list.addEventListener("scroll", update, { passive: true });
    const resize =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    resize?.observe(list);
    return () => {
      list.removeEventListener("scroll", update);
      resize?.disconnect();
    };
  }, []);
  return (
    <div
      ref={row}
      className={[
        "-m-1 flex min-w-0 items-center gap-2 overflow-x-auto p-1 [scrollbar-width:none]",
        "[--fade-end:0px] [--fade-start:0px] data-fade-end:[--fade-end:24px] data-fade-start:[--fade-start:24px]",
        "[mask-image:linear-gradient(to_right,transparent,black_var(--fade-start),black_calc(100%-var(--fade-end)),transparent)]",
      ].join(" ")}
    >
      {children}
    </div>
  );
}
