"use client";

import type { DeviceTileStatus, WidgetFreshness } from "@netrics/contracts";
import { othersLabel, type StudioPlacement } from "@netrics/domain";

import { displayUnit, formatValue } from "@/lib/format-metric";
import { useLocale, useT } from "@/lib/i18n/client";
import { barLayout, type BarEntry } from "@/lib/studio-chart";
import {
  LINE_HEIGHT,
  chartWidgetLayoutWithFooter,
  footerLine,
  u,
} from "@/lib/studio-render";
import {
  metricKeyOf,
  type DataWidget,
  type StudioEnv,
} from "@/lib/studio-widgets";

import { dataWidgetLabel, liveDataState } from "./metric-widget";
import { useBreakdownData } from "./use-widget-data";
import {
  DataStateWidget,
  WidgetFooter,
  WidgetLabel,
  WidgetNotice,
  dataSurfaceOf,
  statusClass,
  useFooterCandidates,
  useFreshnessNotice,
} from "./widget-parts";

export interface BarReading {
  unit: string;
  groups: BarEntry[];
  others: BarEntry | null;
  approximate?: boolean;
}

export interface BarWidgetViewProps {
  label: string;
  reading: BarReading | null;
  notice: string | null;
  /** How far the numbers can be trusted; default ok. */
  status?: DeviceTileStatus;
  /** The connection's name, for the footer; null: none to show. */
  source?: string | null;
  /** The data's last successful sync, for the footer; null: unknown. */
  updatedAt?: string | null;
  /** How far the numbers reach (ADR 0025); absent: the updatedAt footer. */
  freshness?: WidgetFreshness | null;
  /**
   * Nothing to rank because the source was read over the whole period and
   * reported no activity (#799): "No activity in this period" instead of
   * "No data yet".
   */
  noActivity?: boolean;
  placement: StudioPlacement;
  showHeader: boolean;
  fontScale: number;
  loading?: boolean;
}

/**
 * The bar widget: one metric by a dimension, largest first, then "Others".
 * Each bar's label (an app or country name) wraps to two lines and shrinks
 * to the minimum before anything is cut; when the bars do not fit, the
 * smallest groups join "Others".
 */
export function BarWidgetView(input: BarWidgetViewProps) {
  const props = useFreshnessNotice(input);
  const { reading } = props;
  const locale = useLocale();
  const t = useT("screen.widget");
  const candidates = useFooterCandidates(
    props.updatedAt,
    props.source,
    props.freshness,
    props.status,
  );
  const { layout, footer } = chartWidgetLayoutWithFooter(
    {
      type: "bar",
      label: props.label,
      value: null,
      noticeText: props.notice,
      placement: props.placement,
      showHeader: props.showHeader,
      fontScale: props.fontScale,
    },
    footerLine(candidates, {
      type: "bar",
      placement: props.placement,
      showHeader: props.showHeader,
      fontScale: props.fontScale,
    }),
  );
  const surface = dataSurfaceOf(props.status);
  if (surface) {
    return (
      <DataStateWidget
        type="bar"
        surface={surface}
        label={layout.label}
        small={layout.sizes.small}
        source={props.source}
        updatedAt={props.updatedAt}
        freshness={props.freshness}
        placement={props.placement}
        showHeader={props.showHeader}
        fontScale={props.fontScale}
        {...(surface === "no_data" && props.noActivity
          ? { emptyText: t("noActivity") }
          : {})}
      />
    );
  }
  const approx = reading?.approximate ? "≈ " : "";
  const bars = reading
    ? barLayout({
        groups: reading.groups,
        others: reading.others,
        width: layout.chart.width,
        height: layout.chart.height,
        size: layout.sizes.resource,
        othersLabel: othersLabel(locale),
        formatValue: (value) =>
          `${approx}${formatValue(value, reading.unit, locale)}`,
      })
    : null;

  return (
    <article
      className={`sw sw-bar${statusClass(props.status)}`}
      aria-busy={props.loading ?? false}
    >
      <WidgetLabel layout={layout.label} />
      <div className="sw-chart" style={{ height: u(layout.chart.height) }}>
        {bars && bars.rows.length > 0 ? (
          <ol
            className="sw-bars"
            style={{ fontSize: u(bars.size), gap: u(bars.rowGap) }}
          >
            {bars.rows.map((row, index) => (
              <li
                key={`${index}:${row.label.text}`}
                className={row.others ? "sw-bar-row others" : "sw-bar-row"}
              >
                <span className="sw-bar-text">
                  <span
                    className="sw-bar-label"
                    style={{ maxHeight: u(2 * bars.size * LINE_HEIGHT) }}
                    title={row.label.truncated ? row.label.text : undefined}
                    data-truncated={row.label.truncated ? "true" : undefined}
                  >
                    {row.label.text}
                  </span>
                  <span
                    className="sw-bar-value"
                    style={{ minWidth: u(bars.valueWidth) }}
                  >
                    {row.valueText}
                  </span>
                </span>
                <span
                  className="sw-bar-track"
                  style={{ height: u(bars.barHeight), marginTop: u(4) }}
                >
                  <span
                    className="sw-bar-fill"
                    style={{ width: `${(row.ratio * 100).toFixed(2)}%` }}
                  />
                </span>
              </li>
            ))}
          </ol>
        ) : reading ? (
          <p className="sw-muted" style={{ fontSize: u(layout.sizes.small) }}>
            {t(props.noActivity ? "noActivity" : "noDataYet")}
          </p>
        ) : (
          <p
            className="sw-value sw-placeholder"
            style={{ fontSize: u(layout.sizes.resource) }}
          >
            {props.loading ? "…" : "—"}
          </p>
        )}
      </div>
      {props.notice ? (
        <WidgetNotice
          size={layout.sizes.small}
          stale={props.status === "stale"}
        >
          {props.notice}
        </WidgetNotice>
      ) : footer ? (
        <WidgetFooter size={layout.sizes.small} candidates={candidates}>
          {footer}
        </WidgetFooter>
      ) : null}
    </article>
  );
}

/** A bar widget's props apart from its placement on a slide. */
export type BarReadingProps = Omit<
  BarWidgetViewProps,
  "placement" | "showHeader" | "fontScale"
>;

/** A bar widget's live groups, for the slide and the scroll view. */
export function useLiveBar(
  widget: Extract<DataWidget, { type: "bar" }>,
  env: StudioEnv,
): BarReadingProps {
  const { data, error, loading } = useBreakdownData(
    env.workspaceId,
    widget,
    undefined,
    env.dashboardId,
  );
  const locale = useLocale();
  const metric = env.metrics.get(metricKeyOf(widget));
  const unit = displayUnit(
    data?.metric.unit ?? metric?.unit ?? "",
    data?.currency ?? widget.dimensions.currency,
  );
  return {
    label: dataWidgetLabel(widget, metric),
    reading: data
      ? {
          unit,
          groups: data.groups.map((group) => ({
            label: group.label,
            value: group.value,
          })),
          // The remainder in the viewer's language (the API names it in
          // English for signed-in views).
          others: data.others
            ? { label: othersLabel(locale), value: data.others.value }
            : null,
          approximate: data.conversion !== null,
        }
      : null,
    ...liveDataState(
      {
        error,
        loading,
        loaded: data !== null,
        hasData:
          data !== null && (data.groups.length > 0 || data.others !== null),
        stale: data?.status === "stale",
      },
      env.connections[widget.connectionId],
      locale,
    ),
    source: env.connections[widget.connectionId]?.name ?? null,
    updatedAt:
      env.connections[widget.connectionId]?.state.lastSuccessAt ?? null,
    freshness: data?.freshness ?? null,
    noActivity: data?.noActivity === true,
    loading,
  };
}

/** A bar widget that queries its own groups (signed-in pages). */
export function LiveBarWidget({
  widget,
  env,
}: {
  widget: Extract<DataWidget, { type: "bar" }>;
  env: StudioEnv;
}) {
  return (
    <BarWidgetView
      {...useLiveBar(widget, env)}
      placement={widget}
      showHeader={env.showHeader}
      fontScale={env.fontScale}
    />
  );
}
