"use client";
import { MeasureWidgetView } from "./measure-widget";

import type { ComponentProps } from "react";
import type { DeviceWidget } from "@netrics/contracts";
import type { Locale } from "@netrics/domain";

import { deviceStreamFreshness } from "@/lib/freshness";
import { useLocale } from "@/lib/i18n/client";
import { useExpired } from "@/lib/use-expired";
import type { ScreenPlacement } from "@/lib/studio-render";
import type { StudioImages } from "@/lib/studio-widgets";
import { deviceTileNotice } from "@/lib/tile-status";

import { BarWidgetView, type BarReadingProps } from "./bar-widget";
import { GaugeWidgetView, type GaugeReadingProps } from "./gauge-widget";
import { LiveClockWidget } from "./clock-widget";
import { LiveCountdownWidget } from "./countdown-widget";
import { ImageWidgetView } from "./image-widget";
import { ItemsWidgetView, type ItemsWidgetItemView } from "./items-widget";
import { RowsWidgetView } from "./rows-widget";
import { StateWidgetView } from "./state-widget";
import { LineWidgetView, type LineReadingProps } from "./line-widget";
import { MetricWidgetView, type MetricReadingProps } from "./metric-widget";
import { StatusWidgetView, type StatusReadingProps } from "./status-widget";
import { TableWidgetView, type TableReadingProps } from "./table-widget";
import { CompareWidgetView, type CompareReadingProps } from "./compare-widget";
import { ReviewWidgetView, deviceReviewReading } from "./review-widget";
import { WidgetFailed } from "./slide-canvas";
import { TextWidgetView } from "./text-widget";

/** What a payload widget needs besides itself. */
export interface DeviceWidgetEnv {
  /** The payload's time zone: chart labels and clocks without their own. */
  timeZone: string;
  fontScale: number;
  showHeader: boolean;
  images: StudioImages;
}

export type DeviceDataWidget = Extract<
  DeviceWidget,
  { type: "metric" | "line" | "bar" | "table" | "compare" }
>;

function metricOf(data: DeviceDataWidget["data"]) {
  return data.kind && data.granularity
    ? { kind: data.kind, granularity: data.granularity, better: data.better }
    : null;
}

/**
 * A payload metric's reading (the numbers the server computed), shared by
 * the slide widget and the kiosk's scroll view card.
 */
export function deviceMetricReading(
  widget: Extract<DeviceWidget, { type: "metric" }>,
  timeZone: string,
  locale: Locale,
): MetricReadingProps {
  const { data } = widget;
  return {
    label: widget.label,
    period: data.period,
    aggregation: data.aggregation,
    metric: metricOf(data),
    reading:
      data.unit === null
        ? null
        : {
            value: data.value,
            unit: data.unit,
            delta: data.change.delta,
            ratio: data.change.ratio,
            series: data.spark.map((value) => ({ value })),
            timeZone,
            approximate: data.conversion !== null,
          },
    notice: deviceTileNotice(data.status, data.updatedAt, locale),
    status: data.status,
    updatedAt: data.updatedAt,
    freshness: data.freshness ?? null,
    source: null,
    options: widget.options,
  };
}

/** A payload line widget's reading. */
export function deviceLineReading(
  widget: Extract<DeviceWidget, { type: "line" }>,
  timeZone: string,
  locale: Locale,
): LineReadingProps {
  const { data } = widget;
  const previous =
    data.previous.length > 0
      ? data.buckets.map((bucket, index) => ({
          bucket,
          value: data.previous[index] ?? null,
        }))
      : null;
  return {
    label: widget.label,
    period: data.period,
    reading:
      data.unit === null
        ? null
        : {
            value: data.value,
            unit: data.unit,
            series: data.buckets.map((bucket, index) => ({
              bucket,
              value: data.values[index] ?? null,
            })),
            previous,
            timeZone,
            approximate: data.conversion !== null,
          },
    notice: deviceTileNotice(data.status, data.updatedAt, locale),
    status: data.status,
    updatedAt: data.updatedAt,
    freshness: data.freshness ?? null,
    options: widget.options,
  };
}

/** A payload bar widget's reading. */
export function deviceBarReading(
  widget: Extract<DeviceWidget, { type: "bar" }>,
  locale: Locale,
): BarReadingProps {
  const { data } = widget;
  return {
    label: widget.label,
    reading:
      data.unit === null
        ? null
        : {
            unit: data.unit,
            groups: data.bars.map((bar) => ({
              label: bar.label,
              value: bar.value,
            })),
            others: data.others
              ? { label: data.others.label, value: data.others.value }
              : null,
            approximate: data.conversion !== null,
          },
    notice: deviceTileNotice(data.status, data.updatedAt, locale),
    status: data.status,
    updatedAt: data.updatedAt,
    freshness: data.freshness ?? null,
    noActivity: data.noActivity === true,
  };
}

/** A payload table widget's reading (ADR 0019 section 6). */
export function deviceTableReading(
  widget: Extract<DeviceWidget, { type: "table" }>,
  locale: Locale,
): TableReadingProps {
  const { data } = widget;
  return {
    label: widget.label,
    period: data.period,
    options: widget.options,
    reading:
      data.unit === null
        ? null
        : {
            unit: data.unit,
            better: data.better,
            columns: data.columns,
            rows: data.rows.map((row) => ({
              label: row.label,
              value: row.value,
              previousValue: row.previousValue,
              ratio: row.ratio,
            })),
            others: data.others
              ? { label: data.others.label, value: data.others.value }
              : null,
            approximate: data.conversion !== null,
          },
    notice: deviceTileNotice(data.status, data.updatedAt, locale),
    status: data.status,
    updatedAt: data.updatedAt,
    freshness: data.freshness ?? null,
    noActivity: data.noActivity === true,
  };
}

/**
 * A payload status board's reading (ADR 0019 section 7), with each
 * source's freshness streams when the payload lists them (#727).
 */
export function deviceStatusReading(
  widget: Extract<DeviceWidget, { type: "status" }>,
): StatusReadingProps {
  const streams = Object.fromEntries(
    widget.data.items.flatMap((item) =>
      item.streams?.length
        ? [[item.connectionId, item.streams.map(deviceStreamFreshness)]]
        : [],
    ),
  );
  return {
    label: widget.label,
    options: widget.options,
    items: widget.data.items,
    ...(Object.keys(streams).length > 0 ? { streams } : {}),
  };
}

/**
 * A payload compare widget's reading (ADR 0019 section 10): the operands
 * and the ratio the server computed. A side whose query failed has no
 * unit; the widget then shows no numbers.
 */
export function deviceCompareReading(
  widget: Extract<DeviceWidget, { type: "compare" }>,
  locale: Locale,
  /**
   * Past the payload's `expiresAt` (#539): a screen playing its last
   * payload offline shows no values, as an empty compare.
   */
  expired = false,
): CompareReadingProps {
  const data = expired ? expiredCompareData(widget.data) : widget.data;
  const { numerator, denominator } = data;
  return {
    label: widget.label,
    period: data.period,
    options: widget.options,
    reading:
      numerator.unit === null || denominator.unit === null
        ? null
        : {
            numerator: { ...numerator, unit: numerator.unit },
            denominator: { ...denominator, unit: denominator.unit },
            ratio: {
              value: data.ratio.value,
              previousValue: data.ratio.previousValue,
            },
            unit: data.unit,
            better: data.better,
          },
    notice: deviceTileNotice(data.status, data.updatedAt, locale),
    status: data.status,
    updatedAt: data.updatedAt,
    freshness: data.freshness ?? null,
  };
}

/**
 * A payload goal widget's reading (ADR 0019 section 5): the server
 * resolved the goal; the time left is worded here from the screen's clock
 * in the payload's zone.
 */
export function deviceGaugeReading(
  widget: Extract<DeviceWidget, { type: "gauge" }>,
  timeZone: string,
  locale: Locale,
): GaugeReadingProps {
  const { data } = widget;
  return {
    label: widget.label,
    deleted: data.goal === null,
    options: widget.options,
    reading:
      data.unit === null ||
      data.target === null ||
      data.periodEnd === null ||
      data.period === null
        ? null
        : {
            period: data.period,
            value: data.value,
            target: data.target,
            progress: data.progress,
            reachedAt: data.reachedAt,
            periodEnd: data.periodEnd,
            unit: data.unit,
            approximate: data.conversion !== null,
          },
    notice: deviceTileNotice(data.status, data.updatedAt, locale),
    status: data.status,
    updatedAt: data.updatedAt,
    freshness: data.freshness ?? null,
    timeZone,
  };
}

/**
 * A widget of a device payload (schema 2 or 3, #219, #281) with the data
 * the server computed: the same display components as the signed-in
 * pages, no further requests (images arrive as `blob:` URLs in
 * `env.images`). On a screen view canvas the widget carries its placement
 * in the screen's format.
 */
/** A compare's device data without its values, once they expired (#539). */
function expiredCompareData(
  data: Extract<DeviceWidget, { type: "compare" }>["data"],
): Extract<DeviceWidget, { type: "compare" }>["data"] {
  return {
    ...data,
    status: "no_data",
    numerator: { ...data.numerator, value: null },
    denominator: { ...data.denominator, value: null },
    ratio: { ...data.ratio, value: null, previousValue: null },
  };
}

/** A payload compare widget, hidden at its retention deadline (#539). */
function DeviceCompareView({
  widget,
  common,
  locale,
}: {
  widget: Extract<DeviceWidget, { type: "compare" }> & ScreenPlacement;
  common: Omit<
    ComponentProps<typeof CompareWidgetView>,
    keyof CompareReadingProps
  >;
  locale: Locale;
}) {
  const expired = useExpired(widget.data.expiresAt);
  return (
    <CompareWidgetView
      {...common}
      {...deviceCompareReading(widget, locale, expired)}
    />
  );
}

/**
 * A payload items widget's items (#810) with the images the screen loaded
 * from netrics (the payload's `images`); an image it does not have shows
 * the placeholder tile.
 */
export function deviceItemViews(
  widget: Extract<DeviceWidget, { type: "items" }>,
  images: StudioImages,
): ItemsWidgetItemView[] {
  return widget.data.items.map((item) => {
    const image = item.imageId ? images.get(item.imageId) : undefined;
    return {
      title: item.title,
      subtitle: item.subtitle,
      time: item.time,
      image: image
        ? { src: image.url, width: image.width, height: image.height }
        : null,
    };
  });
}

export function DeviceWidgetView({
  widget,
  env,
}: {
  widget: DeviceWidget & ScreenPlacement;
  env: DeviceWidgetEnv;
}) {
  const locale = useLocale();
  const common = {
    placement: widget,
    showHeader: env.showHeader,
    fontScale: env.fontScale,
  };
  switch (widget.type) {
    case "measure":
      return (
        <MeasureWidgetView
          fontScale={env.fontScale}
          widget={{
            title: widget.label,
            binding: { measureIds: widget.measureIds, groupBy: widget.groupBy },
            options: widget.options,
          }}
          data={widget.data}
          audience="viewer"
          placement={widget}
          showHeader={env.showHeader}
        />
      );
    case "metric":
      return (
        <MetricWidgetView
          {...common}
          {...deviceMetricReading(widget, env.timeZone, locale)}
        />
      );
    case "line":
      return (
        <LineWidgetView
          {...common}
          {...deviceLineReading(widget, env.timeZone, locale)}
        />
      );
    case "bar":
      return (
        <BarWidgetView {...common} {...deviceBarReading(widget, locale)} />
      );
    case "table":
      return (
        <TableWidgetView {...common} {...deviceTableReading(widget, locale)} />
      );
    case "status":
      return <StatusWidgetView {...common} {...deviceStatusReading(widget)} />;
    case "compare":
      return (
        <DeviceCompareView widget={widget} common={common} locale={locale} />
      );
    case "gauge":
      return (
        <GaugeWidgetView
          {...common}
          {...deviceGaugeReading(widget, env.timeZone, locale)}
        />
      );
    case "review":
      return (
        <ReviewWidgetView
          {...common}
          {...deviceReviewReading(widget, env.images, locale)}
        />
      );
    case "items":
      return (
        <ItemsWidgetView
          {...common}
          label={widget.label}
          items={deviceItemViews(widget, env.images)}
          options={widget.options}
          status={widget.data.status}
          warnings={widget.data.warnings}
          audience="viewer"
        />
      );
    case "state":
      return (
        <StateWidgetView
          {...common}
          label={widget.label}
          items={widget.data.items}
          total={widget.data.total}
          counts={widget.data.counts}
          options={widget.options}
          status={widget.data.status}
          freshness={widget.data.freshness ?? null}
          warnings={widget.data.warnings}
          audience="viewer"
        />
      );
    case "rows":
      return (
        <RowsWidgetView
          label={widget.label}
          data={widget.data}
          audience="viewer"
          placement={widget}
          showHeader={env.showHeader}
          fontScale={env.fontScale}
        />
      );
    case "image":
      return (
        <ImageWidgetView
          widget={{ title: widget.label, options: widget.options }}
          image={env.images.get(widget.imageId) ?? null}
        />
      );
    case "text":
      return (
        <TextWidgetView
          {...common}
          text={widget.text}
          options={widget.options}
        />
      );
    case "clock":
      return (
        <LiveClockWidget
          {...common}
          options={widget.options}
          // Without its own zone the server sends the workspace's for
          // older screens and `followsViewer`: the viewer's zone (#736).
          timeZone={widget.options.timeZone}
          followsViewer={widget.options.followsViewer}
        />
      );
    case "countdown":
      return (
        <LiveCountdownWidget
          {...common}
          title={null}
          label={widget.label}
          options={widget.options}
          workspaceTimeZone={env.timeZone}
        />
      );
    default:
      // A widget type this build does not know (a newer server).
      return <WidgetFailed />;
  }
}
