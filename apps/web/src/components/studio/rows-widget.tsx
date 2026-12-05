"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";

import {
  SOURCE_NOT_SYNCED_WARNING,
  type DashboardWidget,
  type RowsWidgetData,
  type WidgetFreshness,
} from "@netrics/contracts";
import {
  MEASURE_TABLE_METRICS,
  freshnessLevelFit,
  measureTextWidth,
  rowsColumnNumeric,
  rowsWidgetColumnWidths,
  rowsWidgetDistinctShown,
  rowsWidgetLabel,
  rowsWidgetRowsShown,
} from "@netrics/domain";

import { ApiError, apiErrorMessage } from "@/lib/api";
import { previewDashboardMeasures } from "@/lib/dashboard-data-api";
import { useLocale, useT } from "@/lib/i18n/client";
import { contentBox, type ScreenPlacement } from "@/lib/studio-render";
import type { StudioEnv } from "@/lib/studio-widgets";
import { useViewerTimeZone } from "@/lib/viewer-time-zone";

import { useNow } from "./clock-widget";
import { useDashboardData } from "./dashboard-data-provider";
import { useRowRise } from "./enter-motion";
import {
  FreshnessPartsLine,
  FreshnessSourceLines,
  measureCellText,
  measureFreshnessLine,
  sourceHealthNotices,
} from "./measure-widget";

// The rows widget (#948, ADR 0032 §7): the rows of a table, or the
// distinct combinations of a model's dimensions, as a table with a head,
// one line per row and cell (text that does not fit ends with "…", the
// whole text in its tooltip), cells formatted by type with the shared
// formatter (units and currencies per cell), the rows that fit the tile
// and "N of M", and the measure widget's footer: notices, source health,
// freshness and the filters that do not apply.

export type RowsWidget = Extract<DashboardWidget, { type: "rows" }>;

/** What a rows widget shows: the dashboard's data or a payload's. */
export type RowsViewData = Pick<
  RowsWidgetData,
  | "status"
  | "columns"
  | "rows"
  | "totalRows"
  | "distinct"
  | "sourceHealth"
  | "warnings"
> & {
  error?: string | null;
  exclusions?: RowsWidgetData["exclusions"];
  freshness?: WidgetFreshness;
};

export interface RowsWidgetViewProps {
  label: string;
  data: RowsViewData | null;
  loading?: boolean;
  /** "viewer": paired screens, short wording (as measure widgets). */
  audience?: "editor" | "viewer";
  /**
   * Where the widget sits on a slide: the rows that fit its tile, with
   * "N of M". Absent (scroll cards, which grow): every row.
   */
  placement?: ScreenPlacement;
  showHeader?: boolean;
  fontScale?: number;
  /** Signed-in pages: source notices link to their connection. */
  workspaceId?: string;
}

export function RowsWidgetView({
  label,
  data,
  loading = false,
  audience = "editor",
  placement,
  showHeader = true,
  fontScale = 1,
  workspaceId,
}: RowsWidgetViewProps) {
  const t = useT("data"),
    common = useT("common"),
    locale = useLocale();
  const viewer = audience === "viewer";
  const clock = useNow();
  const timeZone = useViewerTimeZone();
  const bodyRef = useRef<HTMLTableSectionElement>(null);
  useRowRise(bodyRef);
  const failed =
    data !== null && (Boolean(data.error) || data.status === "outage");
  const stale = data?.status === "stale";
  const rows = failed ? [] : (data?.rows ?? []);
  const columns = data?.columns ?? [];
  // A failed read shows the error state (ADR 0032 §6, owner decision):
  // the code's wording for editors, a short line on screens.
  const error = !failed
    ? null
    : viewer
      ? t("dashboard.viewer.unavailable")
      : data?.error
        ? apiErrorMessage(new ApiError(400, data.error), locale)
        : t("dashboard.viewer.unavailable");
  const texts = rows.map((row) =>
    columns.map((column) =>
      measureCellText(row.cells[column.id], {
        locale,
        yes: t("true"),
        no: t("false"),
        timeZone,
        format: column.format,
      }),
    ),
  );
  const freshness = measureFreshnessLine(
    data ? { ...data, error: data.error ?? null } : null,
    { locale, now: clock.getTime(), timeZone },
  );
  const sourceLines =
    freshness?.levels.length && !freshness.warning
      ? placement
        ? freshness.levels[
            freshnessLevelFit(
              freshness.levels,
              contentBox(placement, showHeader).width,
              fontScale,
              "web",
            )
          ]!
        : freshness.card
      : null;
  const cardParts =
    freshness && !sourceLines && !placement && !freshness.warning
      ? (freshness.named ?? freshness.parts)
      : null;
  const notices = [
    ...(stale
      ? [t(viewer ? "dashboard.viewer.stale" : "dashboard.staleModel")]
      : []),
    // A source turned off on its connection (#1023), as a measure widget.
    ...(!failed && data?.warnings?.includes(SOURCE_NOT_SYNCED_WARNING)
      ? [t(viewer ? "dashboard.viewer.notSynced" : "dashboard.notSynced")]
      : []),
  ];
  const sourceNotices = sourceHealthNotices(data?.sourceHealth, viewer, t);
  const distinct = Boolean(!failed && data?.distinct && rows.length > 0);
  // The lines under the rows, in the order they render: the rows give way
  // first, so the footer is never cut.
  const footer: (string | null)[] = [
    ...notices,
    ...sourceNotices.map((notice) => notice.message),
    ...(freshness ? (sourceLines ?? [null]).map(() => null) : []),
    ...(data?.exclusions ?? []).map((exclusion) => exclusion.reason),
  ];
  const total = Math.max(data?.totalRows ?? 0, rows.length);
  // Distinct combinations (a model, a table without keys that fit) count
  // as such: "12 of 87 combinations", else "12 of 87 rows", as on tvOS.
  const rowsLine = (shown: number, all: number) =>
    t(
      distinct
        ? "dashboard.rows.shownCombinations"
        : "dashboard.rows.shownRows",
      { shown, total: all },
    );
  const box = placement ? contentBox(placement, showHeader) : null;
  const pixel = placement?.unitPx ? 1 / placement.unitPx : 1;
  const fitInput = box && {
    label,
    ...box,
    fontScale,
    pixel,
    font: "web" as const,
    rows: rows.length,
    total,
    footer,
    rowsLine,
  };
  // Distinct combinations always say so (#948 review, as on tvOS): the
  // note while every row fits with it, else the count line, also where
  // only the note would cut a row.
  const fit: { shown: number; rowsLine: string | null; note: boolean } =
    fitInput && rows.length
      ? distinct
        ? rowsWidgetDistinctShown({
            ...fitInput,
            note: t("dashboard.rows.distinct"),
          })
        : { ...rowsWidgetRowsShown(fitInput), note: false }
      : {
          shown: rows.length,
          rowsLine: total > rows.length ? rowsLine(rows.length, total) : null,
          note: distinct && total <= rows.length,
        };
  const distinctNote = distinct && fit.note;
  const shown = texts.slice(0, fit.shown);
  const numeric = columns.map((column) => rowsColumnNumeric(column.type));
  // On a slide the widths come from the domain (numbers keep theirs, text
  // shares the rest); scroll cards let the browser lay the table out.
  const widths = box
    ? rowsWidgetColumnWidths({
        width: box.width,
        fontScale,
        pixel,
        font: "web",
        columns: columns.map((column, index) => ({
          head: column.name,
          numeric: numeric[index]!,
          cells: shown.map((row) => row[index]!),
        })),
      })
    : null;
  const cell = MEASURE_TABLE_METRICS.cell * fontScale;
  /** Whether a text is wider than its column (it ends with "…"). */
  const cut = (text: string, column: number, weight: "regular" | "semibold") =>
    widths === null ||
    measureTextWidth(text, cell, weight, "web") >
      widths[column]! - MEASURE_TABLE_METRICS.cellPadding - pixel;
  return (
    <article
      className={`sw sw-measure sw-rows${stale ? " sw-stale" : ""}`}
      style={{ "--measure-scale": fontScale } as CSSProperties}
      aria-busy={loading}
    >
      <h3 className="sw-measure-title">{label}</h3>
      {error ? (
        <p className="sw-notice" role="status">
          {error}
        </p>
      ) : !data ? (
        <p>{loading ? common("loading") : "—"}</p>
      ) : rows.length === 0 ? (
        <p>
          {viewer ? t("dashboard.viewer.noData") : t("dashboard.rows.empty")}
        </p>
      ) : fit.shown === 0 ? null : (
        <div className="sw-rows-scroll">
          <table className="sw-measure-table sw-rows-table">
            {widths ? (
              <colgroup>
                {widths.map((width, index) => (
                  <col
                    key={columns[index]!.id}
                    style={{
                      width: `calc(var(--u, 1px) * ${width.toFixed(3)})`,
                    }}
                  />
                ))}
              </colgroup>
            ) : null}
            <thead>
              <tr>
                {columns.map((column, index) => (
                  <th
                    key={column.id}
                    scope="col"
                    className={numeric[index] ? "sw-rows-number" : undefined}
                    title={
                      cut(column.name, index, "semibold")
                        ? column.name
                        : undefined
                    }
                  >
                    {column.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody ref={bodyRef}>
              {shown.map((row, rowIndex) => (
                <tr key={rowIndex} data-rise={rowIndex}>
                  {row.map((text, index) => (
                    <td
                      key={columns[index]!.id}
                      className={numeric[index] ? "sw-rows-number" : undefined}
                      title={cut(text, index, "regular") ? text : undefined}
                    >
                      {text}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {fit.rowsLine && !error ? (
        <p className="sw-measure-scope">{fit.rowsLine}</p>
      ) : null}
      {distinctNote ? (
        <p className="sw-measure-scope sw-rows-distinct">
          {t("dashboard.rows.distinct")}
        </p>
      ) : null}
      {notices.map((notice) => (
        <p className="sw-notice" key={notice}>
          {notice}
        </p>
      ))}
      {sourceNotices.map(({ connectionId, message }) => (
        <p className="sw-notice" key={connectionId}>
          {workspaceId ? (
            <Link
              href={`/workspaces/${workspaceId}/connections/${connectionId}`}
            >
              {message}
            </Link>
          ) : (
            message
          )}
        </p>
      ))}
      {freshness && sourceLines ? (
        <FreshnessSourceLines
          lines={sourceLines}
          plain={freshness.plainOf(sourceLines)}
          wrap={!placement}
          title={freshness.levels[0]!.join(" · ")}
        />
      ) : freshness && cardParts ? (
        <p
          className="sw-measure-freshness sw-measure-freshness--wrap"
          title={cardParts.join(" · ")}
          suppressHydrationWarning
        >
          {cardParts.map((part, index) => (
            <span key={index}>{index === 0 ? part : ` · ${part}`}</span>
          ))}
        </p>
      ) : freshness ? (
        <FreshnessPartsLine
          parts={freshness.parts}
          named={freshness.warning ? null : freshness.named}
          warning={freshness.warning}
        />
      ) : null}
      {data?.exclusions?.map((exclusion) => (
        <p className="sw-measure-scope" key={exclusion.filterId}>
          {exclusion.reason}
        </p>
      ))}
    </article>
  );
}

/** A rows widget's error state after a failed request. */
function failedRowsData(widget: Pick<RowsWidget, "id" | "binding">) {
  return {
    widgetId: widget.id,
    status: "outage" as const,
    columns: [],
    rows: [],
    totalRows: 0,
    distinct: false,
    error: "data_storage_failed",
    exclusions: widget.binding.exclusions,
  };
}

/**
 * A rows widget's data for signed-in pages: the dashboard's batch, or its
 * own preview where there is none (the Studio's single widget).
 */
export function useRowsData(
  widget: RowsWidget,
  env: StudioEnv,
): { data: RowsWidgetData | null; loading: boolean } {
  const batch = useDashboardData();
  const [data, setData] = useState<RowsWidgetData | null>(null),
    [loading, setLoading] = useState(true);
  const key = JSON.stringify({
    id: widget.id,
    binding: widget.binding,
    options: widget.options,
    filters: env.dataFilters ?? [],
    values: env.filterValues ?? {},
  });
  const batched = batch?.rows !== undefined;
  useEffect(() => {
    if (batched) return;
    let alive = true;
    const input = JSON.parse(key) as {
      id: string;
      binding: RowsWidget["binding"];
      options: RowsWidget["options"];
      filters: NonNullable<StudioEnv["dataFilters"]>;
      values: NonNullable<StudioEnv["filterValues"]>;
    };
    async function refresh() {
      setLoading(true);
      try {
        const response = await previewDashboardMeasures(
          env.workspaceId,
          input.filters,
          input.values,
          [],
          [],
          [],
          [{ id: input.id, binding: input.binding, options: input.options }],
        );
        if (alive) setData(response.rows[0] ?? null);
      } catch {
        if (alive) setData(failedRowsData(input));
      } finally {
        if (alive) setLoading(false);
      }
    }
    setData(null);
    void refresh();
    const timer = setInterval(() => void refresh(), 60000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [env.workspaceId, key, batched]);
  return batched
    ? { data: batch!.rows!.get(widget.id) ?? null, loading: batch!.loading }
    : { data, loading };
}

/** A rows widget with its own data, for signed-in pages. */
export function LiveRowsWidget({
  widget,
  env,
  fit = false,
}: {
  widget: RowsWidget &
    Partial<Pick<ScreenPlacement, "unitBox" | "unitPx" | "format">>;
  env: StudioEnv;
  /** On a slide: the rows that fit its tile. */
  fit?: boolean;
}) {
  const locale = useLocale();
  const { data, loading } = useRowsData(widget, env);
  return (
    <RowsWidgetView
      label={rowsWidgetLabel(widget.title, locale)}
      data={data}
      loading={loading}
      audience={env.audience ?? "editor"}
      fontScale={env.fontScale}
      workspaceId={env.workspaceId}
      {...(fit ? { placement: widget, showHeader: env.showHeader } : {})}
    />
  );
}
