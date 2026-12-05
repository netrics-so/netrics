/**
 * Readability per screen format (ADR 0017, section 6): the rules of ADR
 * 0015 section 8, checked for a slide in every format, auto or custom.
 *
 * `formatWarnings` is what the dashboard API returns per slide and the
 * Studio shows as badges per format. It is pure and cheap (a few hundred
 * width estimates per slide), so the server computes it on every GET.
 *
 * The text widget fit (`textWidgetFit`) and the header fit (`headerFit`)
 * are the renderers' rules too: the web renders text widgets with
 * `textWidgetFit`, and the header rule for narrow formats (the dashboard
 * name wraps to two lines before it shrinks, the slide name is dropped
 * before the name is cut) is specified here for both renderers.
 */
import {
  slideLayoutFor,
  studioReadingOrder,
  type CustomLayout,
  type LayoutPlacement,
  type LayoutWidget,
} from "./screen-formats.js";
import {
  SCREEN_FORMATS,
  clockLayout,
  SCREEN_FORMAT_KEYS,
  STUDIO_MIN_WIDGET_SIZE,
  STUDIO_SPACING,
  estimateTextWidth,
  hasWidgetLabel,
  isInsideFormatGrid,
  labelFit,
  measureTableLayout,
  measureSplitLayout,
  MEASURE_SPLIT_SAMPLES,
  parseTextWidget,
  placementRect,
  ROWS_COUNT_SAMPLE,
  ROWS_DISTINCT_SAMPLE,
  ROWS_FOOTER_SAMPLES,
  rowsWidgetDistinctShown,
  rowsWidgetRowsShown,
  screenFrame,
  statusLayout,
  statusRowsShown,
  tableLayout,
  textWidgetSizes,
  wrappedLineCount,
  type ClockDateStyle,
  type ScreenFormat,
  type StudioPlacement,
  type StudioTextBlock,
  type StudioTextSize,
} from "./studio-layout.js";

/** Line height of titles, labels and text, as a multiple of the size. */
export const STUDIO_LINE_HEIGHT = 1.15;

// ---------------------------------------------------------------------------
// Text widgets

/** A widget's content box in units at the format's reference canvas. */
export function contentBoxIn(
  placement: StudioPlacement,
  format: ScreenFormat,
  showHeader: boolean,
): { width: number; height: number } {
  const rect = placementRect(
    placement,
    screenFrame(SCREEN_FORMATS[format].reference, format, showHeader),
  );
  return {
    width: rect.width - 2 * STUDIO_SPACING.widgetPadding,
    height: rect.height - 2 * STUDIO_SPACING.widgetPadding,
  };
}

const SMALLER: Readonly<Record<StudioTextSize, StudioTextSize | null>> = {
  display: "heading",
  heading: "body",
  body: null,
};

function spansText(spans: ReadonlyArray<{ text: string }>): string {
  return spans.map((span) => span.text).join("");
}

/** The height of text blocks wrapped into `width`, in units. */
export function textBlocksHeight(
  blocks: readonly StudioTextBlock[],
  width: number,
  sizes: { paragraph: number; heading1: number; heading2: number },
): number {
  let height = 0;
  blocks.forEach((block, index) => {
    if (index > 0) height += sizes.paragraph * 0.5;
    if (block.kind === "heading") {
      const size = block.level === 1 ? sizes.heading1 : sizes.heading2;
      height +=
        wrappedLineCount(spansText(block.spans), width, size, "bold") *
        size *
        STUDIO_LINE_HEIGHT;
      return;
    }
    for (const line of block.lines) {
      height +=
        Math.max(
          1,
          wrappedLineCount(spansText(line), width, sizes.paragraph, "bold"),
        ) *
        sizes.paragraph *
        STUDIO_LINE_HEIGHT;
    }
  });
  return height;
}

export interface TextWidgetFit {
  blocks: StudioTextBlock[];
  /** The size the text is shown at. */
  size: StudioTextSize;
  sizes: { paragraph: number; heading1: number; heading2: number };
  /** Even body size does not fit: the end is cut off (the Studio warns). */
  overflow: boolean;
}

/**
 * A text widget's blocks and sizes at the format's reference canvas
 * (`16x9`, 1080p, by default): its size option when the text fits
 * (estimated with the conservative glyph widths, bold), else the next
 * smaller option down to body. Never below the minimums.
 */
export function textWidgetFit(input: {
  text: string;
  size: StudioTextSize;
  placement: StudioPlacement;
  fontScale: number;
  showHeader: boolean;
  format?: ScreenFormat;
}): TextWidgetFit {
  const blocks = parseTextWidget(input.text);
  const box = contentBoxIn(
    input.placement,
    input.format ?? "16x9",
    input.showHeader,
  );
  let size: StudioTextSize = input.size;
  for (;;) {
    const sizes = textWidgetSizes(size, input.fontScale);
    const fits = textBlocksHeight(blocks, box.width, sizes) <= box.height;
    const next = SMALLER[size];
    if (fits || next === null) {
      return { blocks, size, sizes, overflow: !fits };
    }
    size = next;
  }
}

// ---------------------------------------------------------------------------
// Header

/** The header's sizes in units (both renderers). */
export const STUDIO_HEADER_METRICS = {
  /** The dashboard name, semibold. */
  name: 36,
  /** The slide name and the clock. */
  meta: 30,
  /** Left and right padding. */
  padding: 32,
  /** Between logo, names and the clock. */
  gap: 20,
  /** At least this much space before the clock. */
  clockSpace: 24,
  /** The logo's height. */
  logo: 48,
} as const;

/** Formats whose header may wrap the dashboard name to two lines. */
export const NARROW_HEADER_FORMATS: readonly ScreenFormat[] = ["3x4", "9x16"];

/** The widest clock text the header reserves room for. */
const CLOCK_SAMPLE = "12:00 PM";

/**
 * Whether a slide name repeats the dashboard name: equal ignoring case and
 * outer spaces (#622). Compared in a fixed locale ("und"), so the server and
 * every browser (a Turkish one with its dotted and dotless i) agree.
 */
export function repeatsName(
  slideName: string | null | undefined,
  dashboardName: string,
): boolean {
  const slide = slideName?.trim() ?? "";
  return (
    slide !== "" &&
    slide.localeCompare(dashboardName.trim(), "und", {
      sensitivity: "accent",
    }) === 0
  );
}

export interface HeaderFit {
  /** The width the names share, in units. */
  width: number;
  /** Lines the dashboard name takes at its full size. */
  nameLines: number;
  /** 1, or 2 in narrow formats. */
  maxNameLines: number;
  /**
   * The slide name fits beside a one-line dashboard name and says something
   * the dashboard name does not; else dropped.
   */
  showSlideName: boolean;
  /** The dashboard name shows in full at its size (no shrinking or cut). */
  fits: boolean;
}

/**
 * How the header fits at the format's reference canvas: the logo (48 units
 * high, at its aspect ratio), the dashboard name (36, semibold), the slide
 * name (30) and the clock (30, room for "12:00 PM") with the paddings and
 * gaps. In narrow formats (`3x4`, `9x16`) the dashboard name wraps to two
 * lines before it shrinks; the slide name is shown only when it fits in
 * full beside a one-line name, so it is dropped before the name is cut.
 * A slide name that repeats the dashboard name (ignoring case and outer
 * spaces, e.g. a template's only slide) is left out: the header shows the
 * title once (#622).
 */
export function headerFit(input: {
  name: string;
  slideName: string | null;
  format: ScreenFormat;
  /** Width / height of the logo image, or null without a logo. */
  logoAspect: number | null;
  /**
   * Text shown beside the clock at its size (the offline note), which
   * takes its room from the names; none by default.
   */
  meta?: string | null;
}): HeaderFit {
  const m = STUDIO_HEADER_METRICS;
  const aspect =
    input.logoAspect !== null &&
    Number.isFinite(input.logoAspect) &&
    input.logoAspect > 0
      ? input.logoAspect
      : null;
  const width =
    SCREEN_FORMATS[input.format].reference.width -
    2 * m.padding -
    (aspect === null ? 0 : m.logo * aspect + m.gap) -
    (2 * m.gap + m.clockSpace) -
    estimateTextWidth(CLOCK_SAMPLE, m.meta) -
    (input.meta ? estimateTextWidth(input.meta, m.meta) + m.clockSpace : 0);
  const maxNameLines = NARROW_HEADER_FORMATS.includes(input.format) ? 2 : 1;
  const name = input.name.trim();
  const nameLines = Math.max(
    1,
    wrappedLineCount(name, Math.max(0, width), m.name, "semibold"),
  );
  const slideName = input.slideName?.trim() ?? "";
  const showSlideName =
    slideName !== "" &&
    !repeatsName(slideName, name) &&
    nameLines === 1 &&
    estimateTextWidth(name, m.name, "semibold") +
      m.gap +
      estimateTextWidth(slideName, m.meta) <=
      width;
  return {
    width,
    nameLines,
    maxNameLines,
    showSlideName,
    fits: width > 0 && nameLines <= maxNameLines,
  };
}

// ---------------------------------------------------------------------------
// Warnings per format

export type FormatWarningCode =
  /** A data widget's title or resource line would need more than two lines. */
  | "label_cut"
  /** A text widget's text does not fit even at body size. */
  | "text_cut"
  /** The slide needs continuation pages in the format (see `pages`). */
  | "continues"
  /** The widget is hidden in the format's custom layout. */
  | "widget_hidden"
  /** The widget was placed automatically in the custom layout: to review. */
  | "widget_to_review"
  /** A custom placement is below its type's minimum (the server refuses these). */
  | "widget_too_small"
  /** The dashboard name does not fit the header. */
  | "header_name_cut"
  /** A clock's date or zone line does not fit, so the screen leaves it out. */
  | "clock_parts_hidden"
  /**
   * A table's `limit` exceeds the rows that fit (see `rows`); a measure
   * table's rows are counted above its footer lines, and it is info while
   * at least one row fits (screens fit the rows).
   */
  | "rows_cut"
  /** A countdown's target has passed: it shows its text when reached. */
  | "countdown_passed"
  /** A goal widget's goal was deleted: screens show "Goal deleted". */
  | "goal_missing";

export const FORMAT_WARNING_CODES: readonly FormatWarningCode[] = [
  "label_cut",
  "text_cut",
  "continues",
  "widget_hidden",
  "widget_to_review",
  "widget_too_small",
  "header_name_cut",
  "clock_parts_hidden",
  "rows_cut",
  "countdown_passed",
  "goal_missing",
];

/**
 * `attention`: something on the screen is cut off, too small or waits for
 * review: the Studio counts these ("3 formats need attention"). `info`: a
 * consequence of the layout the Studio shows without alarm (continuation
 * pages, which are never truncation, widgets the user hid, and clock
 * lines left out for room).
 */
export type FormatWarningSeverity = "attention" | "info";

export const FORMAT_WARNING_SEVERITY: Readonly<
  Record<FormatWarningCode, FormatWarningSeverity>
> = {
  label_cut: "attention",
  text_cut: "attention",
  continues: "info",
  widget_hidden: "info",
  widget_to_review: "attention",
  widget_too_small: "attention",
  header_name_cut: "attention",
  clock_parts_hidden: "info",
  // Tables (ADR 0019 section 6); a status board's is info (section 7,
  // `STATUS_ROWS_CUT_SEVERITY`).
  rows_cut: "attention",
  // A past target still saves (ADR 0019 section 8): said, not flagged.
  countdown_passed: "info",
  goal_missing: "attention",
};

/** A status board's `rows_cut`: "+N more" is expected, so info. */
export const STATUS_ROWS_CUT_SEVERITY: FormatWarningSeverity = "info";

/**
 * A measure table shows the rows that fit and says "N of M" (#768): fewer
 * rows than its `limit` is info while at least `MEASURE_TABLE_MIN_ROWS`
 * fit; fewer than that (or no room for the footer) is attention.
 */
export const MEASURE_ROWS_FITTED_SEVERITY: FormatWarningSeverity = "info";
export const MEASURE_TABLE_MIN_ROWS = 1;

export interface FormatWarningItem {
  format: ScreenFormat;
  code: FormatWarningCode;
  severity: FormatWarningSeverity;
  /** The widget concerned, or null for the slide (pages, header). */
  widgetId: string | null;
  /** `continues`: how many pages the slide takes; else null. */
  pages: number | null;
  /** `rows_cut`: the rows shown of the rows asked for ("4 of 8"); else null. */
  rows: { shown: number; limit: number } | null;
}

/** A widget of a slide as the checks need it. */
export interface ReadabilityWidget extends LayoutWidget {
  /** Data widgets: the label as screens show it ("Downloads · Wurfel"). */
  label?: string | null;
  /** Text widgets: the text and its size option. */
  text?: string | null;
  textSize?: StudioTextSize | null;
  /**
   * Clock widgets: the date and zone line options, the zone resolved (the
   * widget's, else the workspace's); null without a zone line.
   */
  clock?: {
    showDate: boolean;
    dateStyle: ClockDateStyle;
    zone: string | null;
  } | null;
  /**
   * Tables, measure tables (a measure widget in its table view) and rows
   * widgets: the rows asked for (`limit`); status boards: the sources they
   * list (the chosen ones, or every connection of the workspace).
   */
  rows?: number | null;
  /**
   * Rows widgets known to show distinct combinations (a model's, a
   * table's without keys, #948): their note or count line is counted.
   */
  distinct?: boolean;
  /**
   * Measure value views with a grouping (a total with its split, #784):
   * the group lines asked for (`limit`); null otherwise.
   */
  splitLines?: number | null;
  /**
   * Measure value views: what follows each value for its measure's unit
   * (`measureUnitSuffix`, " downloads", " Installationen/Impressionen"),
   * counted in the sample values (#835); none: "".
   */
  valueSuffix?: string | null;
  /**
   * Measure tables: the column heads as screens show them (the grouped
   * dimensions' names, then the measures'); unknown: one line each.
   */
  columns?: readonly string[] | null;
  /**
   * Countdowns: the target as an instant (ISO 8601, resolved in the
   * widget's zone, else the workspace's); null when it does not resolve.
   */
  countdown?: { targetAt: string | null } | null;
  /** Goal widgets: their goal was deleted (or none is chosen). */
  goalMissing?: boolean;
}

export interface ReadabilitySlide {
  name: string | null;
  /** Placed in the primary format. */
  widgets: readonly ReadabilityWidget[];
  /** Custom layouts by format. */
  layouts: Partial<Record<ScreenFormat, CustomLayout>>;
}

export interface ReadabilityContext {
  primaryFormat: ScreenFormat;
  /** The theme's font scale. */
  fontScale: number;
  showHeader: boolean;
  /** The dashboard's name, for the header. */
  dashboardName: string;
  /** The logo's width / height, null without a logo. */
  logoAspect: number | null;
  /** The moment of the check, for countdowns whose target has passed. */
  now?: Date;
}

/**
 * The readability warnings of a slide in one format, in a stable order:
 * the header, continuation pages, then the widgets in the primary's reading
 * order (hidden, to review, too small, label, text or rows cut off,
 * clock lines left out, a goal widget's goal deleted).
 * Labels, text and table rows are measured at the format's reference
 * canvas with the size the widget has in that format's layout (auto or
 * custom).
 */
export function formatWarnings(
  slide: ReadabilitySlide,
  format: ScreenFormat,
  context: ReadabilityContext,
): FormatWarningItem[] {
  const warnings: FormatWarningItem[] = [];
  const warn = (
    code: FormatWarningCode,
    widgetId: string | null,
    pages: number | null = null,
    rows: FormatWarningItem["rows"] = null,
    severity: FormatWarningSeverity = FORMAT_WARNING_SEVERITY[code],
  ) =>
    warnings.push({
      format,
      code,
      severity,
      widgetId,
      pages,
      rows,
    });

  if (
    context.showHeader &&
    !headerFit({
      name: context.dashboardName,
      slideName: slide.name,
      format,
      logoAspect: context.logoAspect,
    }).fits
  ) {
    warn("header_name_cut", null);
  }

  const custom =
    format === context.primaryFormat ? null : (slide.layouts[format] ?? null);
  const pages = slideLayoutFor({
    widgets: slide.widgets,
    primaryFormat: context.primaryFormat,
    format,
    custom,
  });
  if (pages.length > 1) {
    warn("continues", null, Math.min(pages.length, 99));
  }

  const placed = new Map<string, LayoutPlacement>();
  for (const page of pages) {
    for (const placement of page) placed.set(placement.id, placement);
  }
  const customById = new Map(
    (custom?.placements ?? []).map((placement) => [placement.id, placement]),
  );

  for (const widget of studioReadingOrder(slide.widgets)) {
    const own = customById.get(widget.id);
    if (own?.hidden) {
      warn("widget_hidden", widget.id);
      continue;
    }
    if (own?.autoPlaced) {
      warn("widget_to_review", widget.id);
    }
    const placement = placed.get(widget.id);
    if (!placement) continue;
    const minimum = STUDIO_MIN_WIDGET_SIZE[widget.type];
    if (
      own &&
      (placement.w < minimum.w ||
        placement.h < minimum.h ||
        !isInsideFormatGrid(placement, format))
    ) {
      warn("widget_too_small", widget.id);
    }
    if (hasWidgetLabel(widget.type) && widget.label) {
      const fit = labelFit(
        widget.label,
        { type: widget.type, w: placement.w, h: placement.h },
        { fontScale: context.fontScale, format },
      );
      if (!fit.fits) warn("label_cut", widget.id);
    }
    if (widget.type === "gauge" && widget.goalMissing) {
      warn("goal_missing", widget.id);
    }
    if (widget.type === "table" && widget.rows) {
      const box = contentBoxIn(placement, format, context.showHeader);
      const { rowCapacity } = tableLayout({
        label: widget.label ?? "",
        width: box.width,
        height: box.height,
        fontScale: context.fontScale,
      });
      if (widget.rows > rowCapacity) {
        warn("rows_cut", widget.id, null, {
          shown: rowCapacity,
          limit: widget.rows,
        });
      }
    } else if (widget.type === "measure" && widget.rows) {
      // A measure table (#768) shows the rows that fit above its footer
      // lines: fewer than asked for is said (info); not even one row, or
      // not even the footer, is cut (attention).
      const box = contentBoxIn(placement, format, context.showHeader);
      const { rowCapacity } = measureTableLayout({
        label: widget.label ?? "",
        width: box.width,
        height: box.height,
        fontScale: context.fontScale,
        columns: widget.columns ?? null,
      });
      if (widget.rows > rowCapacity) {
        warn(
          "rows_cut",
          widget.id,
          null,
          { shown: rowCapacity, limit: widget.rows },
          rowCapacity >= MEASURE_TABLE_MIN_ROWS
            ? MEASURE_ROWS_FITTED_SEVERITY
            : "attention",
        );
      }
    } else if (widget.type === "rows" && widget.rows) {
      // A rows widget (#948) shows the rows that fit above its footer and
      // says "N of M", as a measure table: fewer than asked for is said
      // (info); not even one row is cut (attention).
      // As screens fit them (#948 review): the count line joins the
      // footer when rows are left out, and takes its room from the rows.
      const box = contentBoxIn(placement, format, context.showHeader);
      // A widget known to show distinct combinations (a model, a table
      // without keys) fits as screens fit it: with its note, or the count
      // line in its place (#948 review).
      const input = {
        label: widget.label ?? "",
        width: box.width,
        height: box.height,
        fontScale: context.fontScale,
        rows: widget.rows,
        total: widget.rows,
        footer: ROWS_FOOTER_SAMPLES,
        rowsLine: () => ROWS_COUNT_SAMPLE,
      };
      const { shown } = widget.distinct
        ? rowsWidgetDistinctShown({ ...input, note: ROWS_DISTINCT_SAMPLE })
        : rowsWidgetRowsShown(input);
      if (shown < widget.rows) {
        warn(
          "rows_cut",
          widget.id,
          null,
          { shown, limit: widget.rows },
          shown >= MEASURE_TABLE_MIN_ROWS
            ? MEASURE_ROWS_FITTED_SEVERITY
            : "attention",
        );
      }
    } else if (widget.type === "measure" && widget.splitLines) {
      // A total with its split (#784): its total of at least the smallest
      // size and the group lines above the footer lines, else cut. The
      // check has no data: it counts the lines asked for, at most
      // MEASURE_SPLIT_SAMPLES.lines (a split is a few groups, such as the
      // stores; more lines than fit give way with "N of M" on screens).
      const lines = Math.min(widget.splitLines, MEASURE_SPLIT_SAMPLES.lines);
      const box = contentBoxIn(placement, format, context.showHeader);
      const fit = measureSplitLayout({
        label: widget.label ?? "",
        width: box.width,
        height: box.height,
        fontScale: context.fontScale,
        // The sample values with the measure's unit (#835).
        total: MEASURE_SPLIT_SAMPLES.total + (widget.valueSuffix ?? ""),
        lines: Array.from({ length: lines }, (): [string, string] => [
          MEASURE_SPLIT_SAMPLES.line[0],
          MEASURE_SPLIT_SAMPLES.line[1] + (widget.valueSuffix ?? ""),
        ]),
        footer: MEASURE_SPLIT_SAMPLES.footer,
      });
      if (!fit.fits)
        warn("rows_cut", widget.id, null, { shown: fit.shown, limit: lines });
    } else if (
      (widget.type === "status" || widget.type === "state") &&
      widget.rows
    ) {
      // More sources (or state items, #875) than rows: the last row says
      // "+N more" (info; the problems sort first, ADR 0019 sections 7
      // and 15).
      const box = contentBoxIn(placement, format, context.showHeader);
      const { rowCapacity } = statusLayout({
        label: widget.label ?? "",
        width: box.width,
        height: box.height,
        fontScale: context.fontScale,
      });
      const { shown } = statusRowsShown(widget.rows, rowCapacity);
      if (shown < widget.rows) {
        warn(
          "rows_cut",
          widget.id,
          null,
          { shown, limit: widget.rows },
          STATUS_ROWS_CUT_SEVERITY,
        );
      }
    } else if (widget.type === "text" && widget.text) {
      const fit = textWidgetFit({
        text: widget.text,
        size: widget.textSize ?? "body",
        placement,
        fontScale: context.fontScale,
        showHeader: context.showHeader,
        format,
      });
      if (fit.overflow) warn("text_cut", widget.id);
    } else if (widget.type === "clock" && widget.clock) {
      const fit = clockLayout({
        placement,
        box: contentBoxIn(placement, format, context.showHeader),
        fontScale: context.fontScale,
        showHeader: context.showHeader,
        time: "00:00",
        ...widget.clock,
      });
      if (fit.hidden) warn("clock_parts_hidden", widget.id);
    } else if (
      widget.type === "countdown" &&
      format === context.primaryFormat &&
      context.now !== undefined &&
      widget.countdown?.targetAt
    ) {
      // Not a matter of the format: said once, in the primary.
      if (Date.parse(widget.countdown.targetAt) <= context.now.getTime()) {
        warn("countdown_passed", widget.id);
      }
    }
  }
  return warnings;
}

/**
 * Every format's warnings for a slide, formats in `SCREEN_FORMAT_KEYS`
 * order (widest first).
 */
export function slideFormatWarnings(
  slide: ReadabilitySlide,
  context: ReadabilityContext,
): FormatWarningItem[] {
  return SCREEN_FORMAT_KEYS.flatMap((format) =>
    formatWarnings(slide, format, context),
  );
}

/**
 * The formats with at least one `attention` warning on any slide, in
 * `SCREEN_FORMAT_KEYS` order ("3 formats need attention").
 */
export function formatsNeedingAttention(
  slides: ReadonlyArray<{
    formatWarnings: ReadonlyArray<{
      format: ScreenFormat;
      severity: FormatWarningSeverity;
    }>;
  }>,
): ScreenFormat[] {
  const found = new Set<ScreenFormat>();
  for (const slide of slides) {
    for (const warning of slide.formatWarnings) {
      if (warning.severity === "attention") found.add(warning.format);
    }
  }
  return SCREEN_FORMAT_KEYS.filter((format) => found.has(format));
}
