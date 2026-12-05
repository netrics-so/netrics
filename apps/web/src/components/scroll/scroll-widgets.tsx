"use client";
import { LiveMeasureWidget } from "@/components/studio/measure-widget";
import { LiveItemsWidget } from "@/components/studio/items-widget";
import { LiveRowsWidget } from "@/components/studio/rows-widget";
import { LiveStateWidget } from "@/components/studio/state-widget";

import { useRef } from "react";

import {
  GAUGE_SPACING,
  countdownLabel,
  estimateTextWidth,
  fitTextSize,
  labelParts,
  othersLabel,
  parseTextWidget,
  periodLabel,
} from "@netrics/domain";

import { Sparkline } from "@/components/sparkline";
import { useNow } from "@/components/studio/clock-widget";
import {
  metricTexts,
  useLiveMetric,
  type MetricReadingProps,
} from "@/components/studio/metric-widget";
import {
  useLiveBar,
  type BarReadingProps,
} from "@/components/studio/bar-widget";
import {
  LineChartSvg,
  useLiveLine,
  type LineReadingProps,
} from "@/components/studio/line-widget";
import {
  useLiveStatus,
  type StatusReadingProps,
} from "@/components/studio/status-widget";
import {
  useLiveTable,
  type TableReadingProps,
} from "@/components/studio/table-widget";
import {
  ReviewStars,
  useLiveReview,
  type ReviewReadingProps,
} from "@/components/studio/review-widget";
import {
  GaugeRing,
  useLiveGauge,
  type GaugeReadingProps,
} from "@/components/studio/gauge-widget";
import {
  useLiveCompare,
  type CompareReadingProps,
} from "@/components/studio/compare-widget";
import { WidgetFailed } from "@/components/studio/slide-canvas";
import { Spans } from "@/components/studio/text-widget";
import {
  WidgetFooter,
  WidgetNotice,
  useFooterCandidates,
  useFreshnessNotice,
} from "@/components/studio/widget-parts";
import {
  comparisonLabel,
  formatCompactValue,
  formatValue,
  sparkBucketLabel,
} from "@/lib/format-metric";
import { useLocale, useT } from "@/lib/i18n/client";
import {
  SCROLL_TYPE,
  SCROLL_UNITS_PER_REM,
  cardUnits,
  scrollChartHeight,
  scrollClockSize,
  scrollCountdownSizes,
  scrollValue,
} from "@/lib/scroll-view";
import { lineChartGeometry } from "@/lib/studio-chart";
import { clockText } from "@/lib/studio-clock";
import {
  statusAgeText,
  statusFooterText,
  statusStreamText,
  statusTone,
} from "@/lib/studio-status";
import { countdownTargetAt, countdownView } from "@/lib/studio-countdown";
import { tableRowTexts, tableSubtitle } from "@/lib/studio-table";
import { reviewAuthorLine } from "@/lib/studio-review";
import { gaugeTexts } from "@/lib/studio-gauge";
import {
  compareChangeText,
  compareFooterCandidates,
  compareOperandTexts,
  compareRatioText,
} from "@/lib/studio-compare";
import { LINE_HEIGHT, u } from "@/lib/studio-render";
import { useClockZone, useViewerTimeZone } from "@/lib/viewer-time-zone";
import {
  type ImageWidget,
  type StudioEnv,
  type StudioImage,
  type StudioWidget,
} from "@/lib/studio-widgets";

// Widget cards of the scroll view (ADR 0017, section 5). They read the same
// numbers as the slide renderers (useLive*, metricTexts) and size text in
// the scroll view's rem-based unit: labels wrap in full and are never cut,
// values shrink and then go compact, charts are 16:9 of their width
// (200–360 px).

/** How wide a card is, to fit values and draw charts. */
export interface ScrollCardSize {
  /** The card's width in CSS px. */
  width: number;
  /** The root font size in CSS px (16 unless the viewer changed it). */
  rootPx: number;
}

/** A data widget's label, wrapped in full: metric, then resource. */
function ScrollLabel({ label }: { label: string }) {
  const parts = labelParts(label);
  return (
    <div className="scroll-label">
      <h3 className="scroll-title" style={{ fontSize: u(SCROLL_TYPE.title) }}>
        {parts.title}
      </h3>
      {parts.resource ? (
        <p
          className="scroll-resource"
          style={{ fontSize: u(SCROLL_TYPE.resource) }}
        >
          {parts.resource}
        </p>
      ) : null}
    </div>
  );
}

function ScrollValue({
  full,
  compact,
  units,
  placeholder,
}: {
  full: string;
  compact: string;
  units: number;
  placeholder: boolean;
}) {
  const value = scrollValue({ full, compact }, units);
  return (
    <p
      className={placeholder ? "scroll-value sw-placeholder" : "scroll-value"}
      style={{ fontSize: u(value.size) }}
      title={value.text !== full ? full : undefined}
    >
      {value.text}
    </p>
  );
}

/** The metric card: label, period, value, change, sparkline, source. */
export function ScrollMetricCard(input: MetricReadingProps & ScrollCardSize) {
  const props = useFreshnessNotice(input);
  const { reading } = props;
  const locale = useLocale();
  const t = useT("screen.widget");
  const texts = metricTexts(props, locale, t);
  const units = cardUnits(props.width, props.rootPx);
  const [footer] = useFooterCandidates(
    props.updatedAt,
    props.source,
    props.freshness,
    props.status,
  );
  return (
    <article
      className="sw scroll-card scroll-card--metric"
      aria-busy={props.loading ?? false}
    >
      <ScrollLabel label={props.label} />
      <p className="sw-muted" style={{ fontSize: u(SCROLL_TYPE.small) }}>
        {texts.periodText}
      </p>
      <ScrollValue
        full={texts.full}
        compact={texts.compact}
        units={units}
        placeholder={reading === null}
      />
      {texts.changeLine ? (
        <p
          className={`sw-change ${texts.change?.tone ?? "neutral"}`}
          style={{ fontSize: u(SCROLL_TYPE.change) }}
        >
          {texts.change ? (
            <>
              {texts.changeLine.short}{" "}
              <span className="sw-comparison">{texts.comparison}</span>
            </>
          ) : (
            texts.changeLine.full
          )}
        </p>
      ) : null}
      {props.options.showSparkline && reading ? (
        <div className="sw-spark scroll-spark">
          <Sparkline
            series={reading.series}
            unit={reading.unit}
            period={props.period}
            timeZone={reading.timeZone}
          />
        </div>
      ) : null}
      {props.notice ? (
        <WidgetNotice size={SCROLL_TYPE.small} stale={props.status === "stale"}>
          {props.notice}
        </WidgetNotice>
      ) : footer ? (
        <WidgetFooter size={SCROLL_TYPE.small}>{footer}</WidgetFooter>
      ) : null}
    </article>
  );
}

/**
 * The line card: label, value and the chart, 16:9 of the card's width
 * within 200–360 px (`scrollChartHeight`).
 */
export function ScrollLineCard(input: LineReadingProps & ScrollCardSize) {
  const props = useFreshnessNotice(input);
  const { reading } = props;
  const locale = useLocale();
  const t = useT("screen.widget");
  const units = cardUnits(props.width, props.rootPx);
  const [footer] = useFooterCandidates(
    props.updatedAt,
    props.source,
    props.freshness,
    props.status,
  );
  const approx = reading?.approximate && reading.value !== null ? "≈ " : "";
  const full = reading
    ? `${approx}${formatValue(reading.value, reading.unit, locale)}`
    : props.loading
      ? "…"
      : "—";
  const compact = reading
    ? `${approx}${formatCompactValue(reading.value, reading.unit, locale)}`
    : full;
  // The chart in units, so axis labels use the scroll view's text size.
  const pxPerUnit =
    (props.rootPx > 0 ? props.rootPx : 16) / SCROLL_UNITS_PER_REM;
  const chartWidth = units;
  const chartHeight = scrollChartHeight(units * pxPerUnit) / pxPerUnit;
  const geometry = reading
    ? lineChartGeometry({
        series: reading.series,
        previous: props.options.showPrevious ? reading.previous : null,
        width: chartWidth,
        height: chartHeight,
        showAxis: props.options.showAxis,
        axisSize: SCROLL_TYPE.small,
        formatValue: (value) => formatCompactValue(value, reading.unit, locale),
        bucketLabel: (bucket) =>
          sparkBucketLabel(bucket, props.period, reading.timeZone, locale),
      })
    : null;
  const summary = reading
    ? props.options.showPrevious && reading.previous
      ? t("lineSummaryPrevious", {
          label: props.label,
          value: full,
          comparison: comparisonLabel(props.period, locale),
        })
      : t("lineSummary", { label: props.label, value: full })
    : props.label;
  return (
    <article
      className="sw scroll-card scroll-card--line"
      aria-busy={props.loading ?? false}
    >
      <ScrollLabel label={props.label} />
      <ScrollValue
        full={full}
        compact={compact}
        units={units}
        placeholder={reading === null}
      />
      <div className="sw-chart scroll-chart" style={{ height: u(chartHeight) }}>
        {geometry ? (
          <LineChartSvg
            geometry={geometry}
            width={chartWidth}
            height={chartHeight}
            summary={summary}
            showAxis={props.options.showAxis}
          />
        ) : reading ? (
          <p className="sw-muted" style={{ fontSize: u(SCROLL_TYPE.small) }}>
            {t("notEnoughData")}
          </p>
        ) : null}
      </div>
      {props.notice ? (
        <WidgetNotice size={SCROLL_TYPE.small} stale={props.status === "stale"}>
          {props.notice}
        </WidgetNotice>
      ) : footer ? (
        <WidgetFooter size={SCROLL_TYPE.small}>{footer}</WidgetFooter>
      ) : null}
    </article>
  );
}

/**
 * The bar card: every group the widget asks for, largest first, then
 * "Others". Labels wrap in full; nothing is folded away for lack of room
 * (the card grows instead).
 */
export function ScrollBarCard(input: BarReadingProps & ScrollCardSize) {
  const props = useFreshnessNotice(input);
  const { reading } = props;
  const locale = useLocale();
  const t = useT("screen.widget");
  const [footer] = useFooterCandidates(
    props.updatedAt,
    props.source,
    props.freshness,
    props.status,
  );
  const approx = reading?.approximate ? "≈ " : "";
  const rows = reading
    ? [
        ...reading.groups.map((group) => ({ ...group, others: false })),
        ...(reading.others
          ? [
              {
                label: reading.others.label || othersLabel(locale),
                value: reading.others.value,
                others: true,
              },
            ]
          : []),
      ]
    : [];
  const max = Math.max(0, ...rows.map((row) => row.value));
  return (
    <article
      className="sw scroll-card scroll-card--bar"
      aria-busy={props.loading ?? false}
    >
      <ScrollLabel label={props.label} />
      {rows.length > 0 && reading ? (
        <ol
          className="sw-bars scroll-bars"
          style={{ fontSize: u(SCROLL_TYPE.resource) }}
        >
          {rows.map((row, index) => (
            <li
              key={`${index}:${row.label}`}
              className={row.others ? "sw-bar-row others" : "sw-bar-row"}
            >
              <span className="sw-bar-text">
                <span className="scroll-bar-label">{row.label}</span>
                <span className="sw-bar-value">
                  {`${approx}${formatValue(row.value, reading.unit, locale)}`}
                </span>
              </span>
              <span className="sw-bar-track scroll-bar-track">
                <span
                  className="sw-bar-fill"
                  style={{
                    width: `${(max > 0 ? (Math.max(0, row.value) / max) * 100 : 0).toFixed(2)}%`,
                  }}
                />
              </span>
            </li>
          ))}
        </ol>
      ) : reading ? (
        <p className="sw-muted" style={{ fontSize: u(SCROLL_TYPE.small) }}>
          {t(props.noActivity ? "noActivity" : "noDataYet")}
        </p>
      ) : (
        <p
          className="scroll-value sw-placeholder"
          style={{ fontSize: u(SCROLL_TYPE.resource) }}
        >
          {props.loading ? "…" : "—"}
        </p>
      )}
      {props.notice ? (
        <WidgetNotice size={SCROLL_TYPE.small} stale={props.status === "stale"}>
          {props.notice}
        </WidgetNotice>
      ) : footer ? (
        <WidgetFooter size={SCROLL_TYPE.small}>{footer}</WidgetFooter>
      ) : null}
    </article>
  );
}

/**
 * The clock card: the time in the accent colour, the date and the zone
 * line; the card grows to fit them, so nothing is left out.
 */
export function ScrollClockCard(
  props: {
    now: Date;
    timeZone: string;
    options: {
      showDate: boolean;
      hour12: boolean;
      /** Absent from older payloads: the short date. */
      dateStyle?: "short" | "long";
      showZone?: boolean;
    };
  } & ScrollCardSize,
) {
  const locale = useLocale();
  const text = clockText(props.now, {
    locale,
    timeZone: props.timeZone,
    hour12: props.options.hour12,
    showDate: props.options.showDate,
    dateStyle: props.options.dateStyle ?? "short",
    showZone: props.options.showZone ?? false,
  });
  const size = scrollClockSize(text.time, cardUnits(props.width, props.rootPx));
  return (
    <div className="sw sw-clock scroll-card scroll-card--clock">
      <time
        className="sw-clock-time"
        style={{ fontSize: u(size) }}
        suppressHydrationWarning
      >
        {text.time}
      </time>
      {text.date ? (
        <span
          className="sw-clock-date"
          style={{ fontSize: u(SCROLL_TYPE.date) }}
          suppressHydrationWarning
        >
          {text.date}
        </span>
      ) : null}
      {text.zone ? (
        <span
          className="sw-clock-zone"
          style={{ fontSize: u(SCROLL_TYPE.small) }}
          suppressHydrationWarning
        >
          {text.zone}
        </span>
      ) : null}
    </div>
  );
}

/** The text card: the widget's markdown-lite, at the web's sizes. */
export function ScrollTextCard({
  text,
  options,
}: {
  text: string;
  options: {
    size: "body" | "heading" | "display";
    align: "start" | "center" | "end";
  };
}) {
  const size = SCROLL_TYPE.text[options.size] ?? SCROLL_TYPE.text.body;
  return (
    <div
      className={`sw sw-text sw-text--${options.align} scroll-card scroll-card--text`}
      style={{ lineHeight: LINE_HEIGHT }}
    >
      {parseTextWidget(text).map((block, index) =>
        block.kind === "heading" ? (
          block.level === 1 ? (
            <h3 key={index} style={{ fontSize: u(size * 1.25) }}>
              <Spans spans={block.spans} />
            </h3>
          ) : (
            <h4 key={index} style={{ fontSize: u(size * 1.1) }}>
              <Spans spans={block.spans} />
            </h4>
          )
        ) : (
          <p key={index} style={{ fontSize: u(size) }}>
            {block.lines.map((line, lineIndex) => (
              <span key={lineIndex}>
                {lineIndex > 0 ? <br /> : null}
                <Spans spans={line} />
              </span>
            ))}
          </p>
        ),
      )}
    </div>
  );
}

/** The image card: the whole image at its aspect, at most half the view. */
export function ScrollImageCard({
  widget,
  image,
}: {
  widget: Pick<ImageWidget, "title" | "options">;
  image: StudioImage | null;
}) {
  const t = useT("screen.widget");
  if (!image) {
    return (
      <div className="sw sw-image--missing scroll-card scroll-card--image">
        <WidgetNotice size={SCROLL_TYPE.small}>
          {t("imageMissing")}
        </WidgetNotice>
      </div>
    );
  }
  return (
    <div className="scroll-card scroll-card--image">
      <img
        src={image.url}
        alt={widget.title ?? ""}
        width={image.width}
        height={image.height}
        loading="lazy"
        decoding="async"
      />
    </div>
  );
}

/**
 * The table card (ADR 0019 section 6): every row the widget asks for, then
 * Others when it shows them. Labels and values are shown in full; the card
 * grows instead of cutting anything.
 */
export function ScrollTableCard(input: TableReadingProps & ScrollCardSize) {
  const props = useFreshnessNotice(input);
  const { reading } = props;
  const locale = useLocale();
  const t = useT("screen.widget");
  const [footer] = useFooterCandidates(
    props.updatedAt,
    props.source,
    props.freshness,
    props.status,
  );
  const rows = reading ? tableRowTexts(reading, props.options, locale) : [];
  const shown = rows.filter((row) => !row.others).length;
  const columns = {
    gridTemplateColumns: props.options.showChange
      ? "minmax(0, 1fr) auto auto"
      : "minmax(0, 1fr) auto",
    columnGap: u(16),
  };
  return (
    <article
      className="sw scroll-card scroll-card--table"
      aria-busy={props.loading ?? false}
    >
      <ScrollLabel label={props.label} />
      <p
        className="sw-muted sw-table-subtitle"
        style={{ fontSize: u(SCROLL_TYPE.small) }}
      >
        {tableSubtitle(shown, props.period, locale)}
      </p>
      {rows.length > 0 && reading ? (
        // One grid for the heads and every row, so the columns line up
        // whatever each value's width.
        <div className="scroll-table" style={columns}>
          <div
            className="sw-table-head"
            style={{ fontSize: u(SCROLL_TYPE.small) }}
            aria-hidden="true"
          >
            <span className="sw-table-head-label">{reading.columns.label}</span>
            <span className="sw-table-head-value">{reading.columns.value}</span>
            {props.options.showChange ? (
              <span className="sw-table-head-value">
                {t("tableChangeHead")}
              </span>
            ) : null}
          </div>
          <ol
            className="sw-table-rows scroll-table-rows"
            style={{ fontSize: u(SCROLL_TYPE.resource) }}
          >
            {rows.map((row, index) => (
              <li
                key={`${index}:${row.label}`}
                className={row.others ? "sw-table-row others" : "sw-table-row"}
              >
                <span className="scroll-table-label">{row.label}</span>
                <span className="sw-table-value">{row.value.full}</span>
                {row.change !== null ? (
                  <span
                    className={`sw-table-change sw-change${row.tone === "neutral" ? "" : ` ${row.tone}`}`}
                  >
                    {row.change}
                  </span>
                ) : null}
              </li>
            ))}
          </ol>
        </div>
      ) : reading ? (
        <p className="sw-muted" style={{ fontSize: u(SCROLL_TYPE.small) }}>
          {t(props.noActivity ? "noActivity" : "noDataYet")}
        </p>
      ) : (
        <p
          className="scroll-value sw-placeholder"
          style={{ fontSize: u(SCROLL_TYPE.resource) }}
        >
          {props.loading ? "…" : "—"}
        </p>
      )}
      {props.notice ? (
        <WidgetNotice size={SCROLL_TYPE.small} stale={props.status === "stale"}>
          {props.notice}
        </WidgetNotice>
      ) : footer ? (
        <WidgetFooter size={SCROLL_TYPE.small}>{footer}</WidgetFooter>
      ) : null}
    </article>
  );
}

/**
 * The status board card (ADR 0019 section 7): every source, attention
 * first, names wrapped in full; the card grows instead of "+N more".
 */
export function ScrollStatusCard(props: StatusReadingProps & ScrollCardSize) {
  const locale = useLocale();
  const t = useT("screen.widget");
  const now = useNow().getTime();
  const timeZone = useViewerTimeZone();
  return (
    <article className="sw scroll-card scroll-card--status">
      <ScrollLabel label={props.label} />
      {props.items.length === 0 ? (
        <p className="sw-muted" style={{ fontSize: u(SCROLL_TYPE.small) }}>
          {t("statusEmpty")}
        </p>
      ) : (
        <ol
          className="sw-status-rows scroll-status-rows"
          style={{ fontSize: u(SCROLL_TYPE.resource) }}
        >
          {props.items.map((item) => [
            <li
              key={item.connectionId}
              className={`sw-status-row ${statusTone(item.status)}`}
              aria-label={t("statusItem", {
                name: item.name,
                status: item.status,
              })}
            >
              <span
                className="sw-status-dot"
                style={{ width: u(14), height: u(14) }}
                aria-hidden="true"
              />
              <span className="scroll-status-name" aria-hidden="true">
                {item.name}
              </span>
              {props.options.showAge ? (
                <span
                  className={
                    item.status === "stale"
                      ? "sw-status-age stale"
                      : "sw-status-age"
                  }
                  style={{ fontSize: u(SCROLL_TYPE.small) }}
                  aria-hidden="true"
                  suppressHydrationWarning
                >
                  {statusAgeText(item.lastSuccessAt, now, locale)}
                </span>
              ) : null}
            </li>,
            ...(props.streams?.[item.connectionId] ?? []).map((stream) => (
              <li
                key={`${item.connectionId}:${stream.freshness.stream}`}
                className="sw-status-row sw-status-stream-row"
              >
                <span
                  className="sw-status-dot"
                  style={{ width: u(14), height: u(14), visibility: "hidden" }}
                  aria-hidden="true"
                />
                <span
                  className={
                    stream.overdue
                      ? "sw-status-stream stale"
                      : "sw-status-stream"
                  }
                  style={{ fontSize: u(SCROLL_TYPE.small) }}
                  suppressHydrationWarning
                >
                  {statusStreamText(
                    stream,
                    { locale, now, timeZone },
                    undefined,
                    item.status,
                  )}
                </span>
              </li>
            )),
          ])}
        </ol>
      )}
      {props.items.length > 0 ? (
        <WidgetFooter size={SCROLL_TYPE.small}>
          {statusFooterText(props.items, locale)}
        </WidgetFooter>
      ) : null}
    </article>
  );
}

/**
 * The compare card (ADR 0019 section 10): the operands with their
 * captions, then the ratio with its label and change; one column wide.
 */
export function ScrollCompareCard(input: CompareReadingProps & ScrollCardSize) {
  const props = useFreshnessNotice(input);
  const { reading, options } = props;
  const locale = useLocale();
  const t = useT("screen.widget");
  const [footer] = compareFooterCandidates(
    useFooterCandidates(
      props.updatedAt,
      props.source,
      props.freshness,
      props.status,
    ),
    locale,
  );
  const units = cardUnits(props.width, props.rootPx);
  const placeholder = props.loading ? "…" : "—";
  const operand = (side: "numerator" | "denominator") => {
    const texts = reading
      ? compareOperandTexts(reading[side], locale)
      : { full: placeholder, compact: placeholder };
    const value = scrollValue(texts, (units - 48) / 2);
    return (
      <span className="sw-compare-operand">
        <span
          className={`sw-value sw-compare-number${reading ? "" : " sw-placeholder"}`}
          style={{ fontSize: u(Math.min(value.size, SCROLL_TYPE.valueMin)) }}
        >
          {value.text}
        </span>
        <span
          className="sw-muted sw-compare-caption"
          style={{ fontSize: u(SCROLL_TYPE.small) }}
        >
          {reading?.[side].label ?? ""}
        </span>
      </span>
    );
  };
  const ratio = reading
    ? compareRatioText(
        reading.ratio.value,
        options.format,
        reading.unit,
        locale,
      )
    : placeholder;
  const change =
    reading && options.showChange
      ? compareChangeText(reading.ratio, options.format, reading.better, locale)
      : null;
  return (
    <article
      className="sw scroll-card scroll-card--compare"
      aria-busy={props.loading ?? false}
    >
      <ScrollLabel label={props.label} />
      <p className="sw-muted" style={{ fontSize: u(SCROLL_TYPE.small) }}>
        {periodLabel(props.period, locale)}
      </p>
      <div className="sw-compare-operands" style={{ columnGap: u(16) }}>
        {operand("numerator")}
        <span
          className="sw-compare-separator"
          aria-hidden="true"
          style={{ fontSize: u(SCROLL_TYPE.valueMin) }}
        >
          /
        </span>
        {operand("denominator")}
      </div>
      <p
        className="sw-compare-ratio-row sw-compare-ratio-row--below"
        style={{ fontSize: u(SCROLL_TYPE.change), columnGap: u(12) }}
      >
        <span
          className={`sw-value sw-compare-ratio${reading ? "" : " sw-placeholder"}`}
          style={{ fontSize: u(SCROLL_TYPE.valueMax) }}
        >
          {ratio}
        </span>
        <span className="sw-compare-ratio-below">
          <span className="sw-compare-ratio-label">
            {options.ratioLabel ?? t("compareRatio")}
          </span>
          {change ? (
            <span
              className={`sw-compare-change sw-change${change.tone === "neutral" ? "" : ` ${change.tone}`}`}
            >
              {change.text}
            </span>
          ) : null}
        </span>
      </p>
      {props.notice ? (
        <WidgetNotice size={SCROLL_TYPE.small} stale={props.status === "stale"}>
          {props.notice}
        </WidgetNotice>
      ) : footer ? (
        <WidgetFooter size={SCROLL_TYPE.small}>{footer}</WidgetFooter>
      ) : null}
    </article>
  );
}

function LiveScrollCompare({
  widget,
  env,
  size,
}: {
  widget: Extract<StudioWidget, { type: "compare" }>;
  env: StudioEnv;
  size: ScrollCardSize;
}) {
  return <ScrollCompareCard {...useLiveCompare(widget, env)} {...size} />;
}

function LiveScrollStatus({
  widget,
  env,
  size,
}: {
  widget: Extract<StudioWidget, { type: "status" }>;
  env: StudioEnv;
  size: ScrollCardSize;
}) {
  return <ScrollStatusCard {...useLiveStatus(widget, env)} {...size} />;
}

/** The ring's diameter in a scroll card: the card's width, at most this. */
const SCROLL_RING_MAX = 240;

/**
 * The goal card (ADR 0019 section 5): label, target line, the ring with
 * the percent or the value inside, the progress line and the footer, in
 * one column.
 */
export function ScrollGaugeCard(input: GaugeReadingProps & ScrollCardSize) {
  const props = useFreshnessNotice(input);
  const locale = useLocale();
  const t = useT("screen.widget");
  const now = useNow();
  const valueRef = useRef<HTMLSpanElement>(null);
  const units = cardUnits(props.width, props.rootPx);
  const [footer] = useFooterCandidates(
    props.updatedAt,
    props.source,
    props.freshness,
    props.status,
  );
  const texts = props.reading
    ? gaugeTexts(props.reading, props.options, now, props.timeZone, locale)
    : null;
  const diameter = Math.max(
    GAUGE_SPACING.ringMin,
    Math.min(units, SCROLL_RING_MAX),
  );
  const stroke = Math.max(
    GAUGE_SPACING.strokeMin,
    diameter * GAUGE_SPACING.strokeShare,
  );
  const suffixSize = SCROLL_TYPE.change;
  const room =
    (diameter - 2 * stroke) * GAUGE_SPACING.valueWidthShare -
    (texts?.suffix
      ? estimateTextWidth(texts.suffix, suffixSize, "semibold") +
        suffixSize * GAUGE_SPACING.suffixGap
      : 0);
  const fits = (text: string) =>
    fitTextSize(text.replace(/\d/g, "0"), room, {
      min: SCROLL_TYPE.small,
      max: SCROLL_TYPE.valueMax,
      weight: "semibold",
    });
  const full = texts ? fits(texts.value.full) : null;
  const shown = texts
    ? full !== null && full >= SCROLL_TYPE.valueMin
      ? texts.value.full
      : texts.value.compact
    : props.loading
      ? "…"
      : "—";
  const valueSize = fits(shown) ?? SCROLL_TYPE.small;
  if (props.deleted) {
    return (
      <article className="sw scroll-card scroll-card--gauge sw--empty">
        <ScrollLabel label={props.label} />
        <p className="sw-muted" style={{ fontSize: u(SCROLL_TYPE.title) }}>
          {t("goalDeleted")}
        </p>
      </article>
    );
  }
  const reached = texts?.reached === true && props.status !== "stale";
  return (
    <article
      className={`sw scroll-card scroll-card--gauge${reached ? " sw-gauge--reached" : ""}${props.status === "stale" ? " sw--stale" : ""}`}
      aria-busy={props.loading ?? false}
    >
      <ScrollLabel label={props.label} />
      {texts ? (
        <p className="sw-muted" style={{ fontSize: u(SCROLL_TYPE.small) }}>
          {texts.target}
        </p>
      ) : null}
      <GaugeRing
        diameter={diameter}
        stroke={stroke}
        fill={texts?.fill ?? 0}
        value={shown}
        valueRef={valueRef}
        valueSize={valueSize}
        suffix={texts?.suffix ?? null}
        suffixSize={suffixSize}
        placeholder={texts === null}
      />
      <p
        className={
          reached
            ? "sw-gauge-progress sw-gauge-progress--reached"
            : "sw-gauge-progress"
        }
        style={{ fontSize: u(SCROLL_TYPE.change) }}
      >
        {texts?.progress ||
          (props.reading === null && !props.loading ? t("noDataShort") : "")}
      </p>
      {props.notice ? (
        <WidgetNotice size={SCROLL_TYPE.small} stale={props.status === "stale"}>
          {props.notice}
        </WidgetNotice>
      ) : footer ? (
        <WidgetFooter size={SCROLL_TYPE.small}>{footer}</WidgetFooter>
      ) : null}
    </article>
  );
}

function LiveScrollGauge({
  widget,
  env,
  size,
}: {
  widget: Extract<StudioWidget, { type: "gauge" }>;
  env: StudioEnv;
  size: ScrollCardSize;
}) {
  return <ScrollGaugeCard {...useLiveGauge(widget, env)} {...size} />;
}

/**
 * The latest-review card (ADR 0019 sections 2 and 12): the stars, the
 * title and the whole text (the card grows; nothing is cut), the author
 * line. States read as on a slide, in words.
 */
export function ScrollReviewCard(input: ReviewReadingProps & ScrollCardSize) {
  const props = useFreshnessNotice(input);
  const { reading } = props;
  const locale = useLocale();
  const t = useT("screen.widget");
  const now = useNow();
  // Only with freshness (ADR 0025): a review card had no footer before.
  const [footer] = useFooterCandidates(
    null,
    null,
    props.freshness,
    props.status,
  );
  const state =
    props.status === "auth_failed"
      ? t("reviewsPaused")
      : props.status === "backfilling"
        ? t("loadingHistory")
        : props.status === "no_data" || (!reading && !props.loading)
          ? t("noReviews")
          : null;
  return (
    <article
      className="sw scroll-card scroll-card--review"
      aria-busy={props.loading ?? false}
    >
      <ScrollLabel label={props.label} />
      {reading && state === null ? (
        <>
          <div className="sw-review-stars-row">
            {props.icon ? (
              <img
                className="sw-review-icon"
                src={props.icon}
                alt=""
                style={{ width: u(48), height: u(48) }}
              />
            ) : null}
            <ReviewStars rating={reading.rating} size={SCROLL_TYPE.change} />
          </div>
          {reading.title ? (
            <p
              className="sw-review-title scroll-review-title"
              style={{ fontSize: u(SCROLL_TYPE.title) }}
            >
              {reading.title}
            </p>
          ) : null}
          {reading.body ? (
            <p
              className="scroll-review-body"
              style={{ fontSize: u(SCROLL_TYPE.resource) }}
            >
              {reading.body}
            </p>
          ) : null}
          <p
            className="sw-muted"
            style={{ fontSize: u(SCROLL_TYPE.small) }}
            suppressHydrationWarning
          >
            {reviewAuthorLine(reading, locale, now.getTime())}
          </p>
        </>
      ) : (
        <p
          className={state ? "sw-muted" : "scroll-value sw-placeholder"}
          style={{ fontSize: u(SCROLL_TYPE.small) }}
        >
          {state ?? "…"}
        </p>
      )}
      {props.notice ? (
        <WidgetNotice size={SCROLL_TYPE.small} stale={props.status === "stale"}>
          {props.notice}
        </WidgetNotice>
      ) : footer && state === null ? (
        <WidgetFooter size={SCROLL_TYPE.small}>{footer}</WidgetFooter>
      ) : null}
    </article>
  );
}

function LiveScrollReview({
  widget,
  env,
  size,
}: {
  widget: Extract<StudioWidget, { type: "review" }>;
  env: StudioEnv;
  size: ScrollCardSize;
}) {
  const { reviewId: _id, ...props } = useLiveReview(widget, env);
  return <ScrollReviewCard {...props} {...size} />;
}

function LiveScrollTable({
  widget,
  env,
  size,
}: {
  widget: Extract<StudioWidget, { type: "table" }>;
  env: StudioEnv;
  size: ScrollCardSize;
}) {
  return <ScrollTableCard {...useLiveTable(widget, env)} {...size} />;
}

function LiveScrollMetric({
  widget,
  env,
  size,
}: {
  widget: Extract<StudioWidget, { type: "metric" }>;
  env: StudioEnv;
  size: ScrollCardSize;
}) {
  return <ScrollMetricCard {...useLiveMetric(widget, env)} {...size} />;
}

function LiveScrollLine({
  widget,
  env,
  size,
}: {
  widget: Extract<StudioWidget, { type: "line" }>;
  env: StudioEnv;
  size: ScrollCardSize;
}) {
  return <ScrollLineCard {...useLiveLine(widget, env)} {...size} />;
}

function LiveScrollBar({
  widget,
  env,
  size,
}: {
  widget: Extract<StudioWidget, { type: "bar" }>;
  env: StudioEnv;
  size: ScrollCardSize;
}) {
  return <ScrollBarCard {...useLiveBar(widget, env)} {...size} />;
}

/**
 * The countdown card (ADR 0019 section 8): one column, compact: the label,
 * the time left (or the text when reached) and the target line.
 */
export function ScrollCountdownCard(
  props: {
    now: Date;
    label: string;
    options: {
      target: string;
      timeZone: string;
      showTarget: boolean;
      doneText: string | null;
      targetAt?: string;
    };
  } & ScrollCardSize,
) {
  const locale = useLocale();
  const view = countdownView({
    now: props.now,
    label: props.label,
    targetAt: countdownTargetAt(props.options),
    timeZone: props.options.timeZone,
    options: props.options,
    placement: { x: 0, y: 0, w: 3, h: 2 },
    showHeader: true,
    fontScale: 1,
    locale,
  });
  const sizes = scrollCountdownSizes(
    view.groups,
    cardUnits(props.width, props.rootPx),
  );
  return (
    <article className="sw sw-countdown scroll-card scroll-card--countdown">
      <ScrollLabel label={props.label} />
      {view.done ? (
        <p
          className="sw-countdown-done"
          style={{ fontSize: u(SCROLL_TYPE.valueMin) }}
          suppressHydrationWarning
        >
          {view.doneText}
        </p>
      ) : (
        <p
          className="sw-countdown-time"
          style={{ fontSize: u(sizes.value) }}
          aria-label={view.text}
          suppressHydrationWarning
        >
          {view.groups.map((group, index) => (
            <span
              key={`${index}:${group.unit}`}
              aria-hidden="true"
              style={index > 0 ? { marginLeft: "0.3em" } : undefined}
            >
              {group.value}
              <span
                className="sw-countdown-unit"
                style={{ fontSize: u(sizes.unit), marginLeft: "0.08em" }}
              >
                {group.unit}
              </span>
            </span>
          ))}
        </p>
      )}
      {view.target ? (
        <p
          className="sw-muted"
          style={{ fontSize: u(SCROLL_TYPE.small) }}
          suppressHydrationWarning
        >
          {view.target}
        </p>
      ) : null}
    </article>
  );
}

function LiveScrollCountdown({
  widget,
  env,
  size,
}: {
  widget: Extract<StudioWidget, { type: "countdown" }>;
  env: StudioEnv;
  size: ScrollCardSize;
}) {
  const now = useNow();
  const locale = useLocale();
  return (
    <ScrollCountdownCard
      now={now}
      label={countdownLabel(widget.title, locale)}
      options={{
        ...widget.options,
        timeZone: widget.options.timeZone ?? env.timeZone,
      }}
      {...size}
    />
  );
}

function LiveScrollClock({
  widget,
  size,
}: {
  widget: Extract<StudioWidget, { type: "clock" }>;
  size: ScrollCardSize;
}) {
  const now = useNow();
  // Its own zone, else the viewer's (#736), as in screen view.
  const timeZone = useClockZone(widget.options.timeZone);
  return (
    <ScrollClockCard
      now={now}
      timeZone={timeZone}
      options={widget.options}
      {...size}
    />
  );
}

/** The box a latest-items card is laid out in (#810): a half-wide slide
 * widget, whatever its placement on the slide. */
export const SCROLL_ITEMS_PLACEMENT = { x: 0, y: 0, w: 6, h: 4 } as const;
// A state card grows with the rows its list shows (#875 review).
export { scrollStatePlacement } from "@/components/studio/state-widget";

/** A widget's scroll view card with its own data (signed-in pages). */
export function LiveScrollWidget({
  widget,
  env,
  size,
}: {
  widget: StudioWidget;
  env: StudioEnv;
  size: ScrollCardSize;
}) {
  switch (widget.type) {
    case "measure":
      return <LiveMeasureWidget widget={widget} env={env} />;
    case "items":
      return (
        <div className="scroll-items">
          <LiveItemsWidget
            widget={{ ...widget, ...SCROLL_ITEMS_PLACEMENT }}
            env={env}
          />
        </div>
      );
    case "state":
      return (
        <div className="scroll-items scroll-state">
          <LiveStateWidget
            widget={{ ...widget, x: 0, y: 0, w: 6, h: 6 }}
            env={env}
            grow
          />
        </div>
      );
    case "rows":
      // Every row, as a measure table's card (#948).
      return <LiveRowsWidget widget={widget} env={env} />;
    case "metric":
      return <LiveScrollMetric widget={widget} env={env} size={size} />;
    case "line":
      return <LiveScrollLine widget={widget} env={env} size={size} />;
    case "bar":
      return <LiveScrollBar widget={widget} env={env} size={size} />;
    case "table":
      return <LiveScrollTable widget={widget} env={env} size={size} />;
    case "review":
      return <LiveScrollReview widget={widget} env={env} size={size} />;
    case "status":
      return <LiveScrollStatus widget={widget} env={env} size={size} />;
    case "compare":
      return <LiveScrollCompare widget={widget} env={env} size={size} />;
    case "gauge":
      return <LiveScrollGauge widget={widget} env={env} size={size} />;
    case "clock":
      return <LiveScrollClock widget={widget} size={size} />;
    case "countdown":
      return <LiveScrollCountdown widget={widget} env={env} size={size} />;
    case "text":
      return <ScrollTextCard text={widget.text} options={widget.options} />;
    case "image":
      return (
        <ScrollImageCard
          widget={widget}
          image={env.images.get(widget.imageId) ?? null}
        />
      );
    default:
      return <WidgetFailed />;
  }
}
