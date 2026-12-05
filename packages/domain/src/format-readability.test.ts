import { describe, expect, it } from "vitest";

import {
  FORMAT_WARNING_CODES,
  FORMAT_WARNING_SEVERITY,
  STUDIO_HEADER_METRICS,
  formatWarnings,
  formatsNeedingAttention,
  headerFit,
  repeatsName,
  slideFormatWarnings,
  textWidgetFit,
  type FormatWarningItem,
  type ReadabilityContext,
  type ReadabilitySlide,
  type ReadabilityWidget,
} from "./format-readability.js";
import { reflowSlide, type CustomLayout } from "./screen-formats.js";
import {
  SCREEN_FORMAT_KEYS,
  estimateTextWidth,
  labelFit,
  type ScreenFormat,
} from "./studio-layout.js";

// Readability per format (ADR 0017 section 6, #280): one case per warning
// kind, in the formats where it shows and not where it does not.

const context: ReadabilityContext = {
  primaryFormat: "16x9",
  fontScale: 1,
  showHeader: true,
  dashboardName: "Overview",
  logoAspect: null,
};

function slide(
  widgets: ReadabilityWidget[],
  layouts: ReadabilitySlide["layouts"] = {},
  name: string | null = "Sales",
): ReadabilitySlide {
  return { name, widgets, layouts };
}

/** "format code widget" per warning, compact for expectations. */
function codes(warnings: readonly FormatWarningItem[]): string[] {
  return warnings.map((warning) =>
    [
      warning.format,
      warning.code,
      warning.widgetId ?? "-",
      ...(warning.pages === null ? [] : [String(warning.pages)]),
    ].join(" "),
  );
}

function byFormat(
  warnings: readonly FormatWarningItem[],
): Record<ScreenFormat, string[]> {
  return Object.fromEntries(
    SCREEN_FORMAT_KEYS.map((format) => [
      format,
      warnings
        .filter((warning) => warning.format === format)
        .map((warning) => `${warning.code} ${warning.widgetId ?? "-"}`),
    ]),
  ) as Record<ScreenFormat, string[]>;
}

/** Two metrics side by side, half the 16:9 grid each. */
const halves = (label: string): ReadabilityWidget[] => [
  { id: "a", type: "metric", x: 0, y: 0, w: 6, h: 2, label },
  { id: "b", type: "metric", x: 6, y: 0, w: 6, h: 2, label },
];

describe("formatWarnings", () => {
  it("a slide that reads well everywhere has none", () => {
    const warnings = slideFormatWarnings(
      slide([
        ...halves("Downloads · Wurfel"),
        {
          id: "t",
          type: "text",
          x: 0,
          y: 2,
          w: 12,
          h: 2,
          text: "## This week\nShip it.",
          textSize: "body",
        },
        { id: "c", type: "clock", x: 0, y: 4, w: 2, h: 1 },
      ]),
      context,
    );
    expect(codes(warnings)).toEqual(
      // The 16:9 slide is too tall for the portrait grid once each widget
      // keeps its minimum: auto continues on a second page, never cuts.
      codes(warnings).filter((code) => code.includes(" continues ")),
    );
  });

  it("label_cut: a long German label fits at 16:9 but not in the narrow formats", () => {
    const label =
      "Registrierungen · Durchschnittliche Bestellwerte aller Neukunden";
    expect(
      byFormat(slideFormatWarnings(slide(halves(label)), context)),
    ).toEqual({
      "21x9": [],
      "16x9": [],
      "4x3": [],
      "3x4": ["label_cut a", "label_cut b"],
      "9x16": ["label_cut a", "label_cut b"],
    });
    // The rule is labelFit at the format's reference canvas, with the size
    // the widget has in the format's layout.
    const portrait = reflowSlide(halves(label), "16x9", "9x16")[0]!;
    expect(portrait.map(({ w }) => w)).toEqual([3, 3]);
    expect(
      labelFit(label, { type: "metric", w: 3, h: 3 }, { format: "9x16" }).fits,
    ).toBe(false);
    expect(
      labelFit(label, { type: "metric", w: 6, h: 2 }, { format: "16x9" }).fits,
    ).toBe(true);
  });

  it("label_cut follows the theme's font scale", () => {
    const label = "Durchschnittliche Sitzungsdauer pro Besucher";
    const widgets: ReadabilityWidget[] = [
      { id: "m", type: "metric", x: 0, y: 0, w: 4, h: 2, label },
    ];
    const at = (fontScale: number) =>
      formatWarnings(slide(widgets), "16x9", { ...context, fontScale });
    expect(codes(at(1))).toEqual([]);
    expect(codes(at(1.3))).toEqual(["16x9 label_cut m"]);
  });

  it("label_cut is checked on charts too, and widgets without a label never warn", () => {
    const label = "Durchschnittliche Bestellwerte aller Neukunden";
    const warnings = formatWarnings(
      slide([
        { id: "l", type: "line", x: 0, y: 0, w: 4, h: 3, label },
        { id: "n", type: "metric", x: 4, y: 0, w: 3, h: 2, label: null },
        { id: "i", type: "image", x: 8, y: 0, w: 1, h: 1 },
      ]),
      "16x9",
      context,
    );
    expect(codes(warnings)).toEqual([]);
    expect(
      codes(
        formatWarnings(
          slide([
            {
              id: "l",
              type: "bar",
              x: 0,
              y: 0,
              w: 4,
              h: 3,
              label: `${label} und Bestandskunden im Vergleichszeitraum`,
            },
          ]),
          "16x9",
          context,
        ),
      ),
    ).toEqual(["16x9 label_cut l"]);
  });

  it("rows_cut: eight rows on a 4 × 4 table at font scale 1.3 show four", () => {
    const table = (rows: number): ReadabilityWidget => ({
      id: "t",
      type: "table",
      x: 0,
      y: 0,
      w: 4,
      h: 4,
      label: "Page views",
      rows,
    });
    const at13 = { ...context, fontScale: 1.3 };
    const warnings = formatWarnings(slide([table(8)]), "16x9", at13);
    expect(codes(warnings)).toEqual(["16x9 rows_cut t"]);
    expect(warnings[0]).toMatchObject({
      severity: "attention",
      rows: { shown: 4, limit: 8 },
    });
    // The rows that fit, or fewer, never warn; at font scale 1 six fit.
    expect(formatWarnings(slide([table(4)]), "16x9", at13)).toEqual([]);
    expect(formatWarnings(slide([table(6)]), "16x9", context)).toEqual([]);
    expect(codes(formatWarnings(slide([table(7)]), "16x9", context))).toEqual([
      "16x9 rows_cut t",
    ]);
  });

  it("rows_cut: a measure table fits its rows; fewer is info, none is attention (#768)", () => {
    const measure = (rows: number, h = 4): ReadabilityWidget => ({
      id: "m",
      type: "measure",
      x: 0,
      y: 0,
      w: 6,
      h,
      label: "Downloads by app and store",
      rows,
    });
    // At h 4 four rows fit above the "N of M" and freshness lines: screens
    // show those and say so (info).
    const warnings = formatWarnings(slide([measure(20)]), "16x9", context);
    expect(codes(warnings)).toEqual(["16x9 rows_cut m"]);
    expect(warnings[0]).toMatchObject({
      severity: "info",
      rows: { shown: 4, limit: 20 },
    });
    expect(formatWarnings(slide([measure(4)]), "16x9", context)).toEqual([]);
    // A full-height table holds many more.
    expect(formatWarnings(slide([measure(10, 8)]), "16x9", context)).toEqual(
      [],
    );
    // Not even one row (or the footer) fits: attention.
    const at13 = { ...context, fontScale: 1.3 };
    const tiny = { ...measure(1, 3), w: 4 };
    expect(formatWarnings(slide([tiny]), "16x9", at13)[0]).toMatchObject({
      severity: "attention",
      rows: { shown: 0, limit: 1 },
    });
    // Without rows (a value view) nothing is measured.
    expect(
      formatWarnings(slide([{ ...measure(20), rows: null }]), "16x9", context),
    ).toEqual([]);
  });

  it("rows_cut: a rows widget fits its rows; fewer is info, none is attention (#948)", () => {
    const rows = (limit: number, h = 4): ReadabilityWidget => ({
      id: "r",
      type: "rows",
      x: 0,
      y: 0,
      w: 6,
      h,
      label: "Customers",
      rows: limit,
    });
    // At h 4 four one-line rows fit above the freshness line.
    const warnings = formatWarnings(slide([rows(10)]), "16x9", context);
    expect(codes(warnings)).toEqual(["16x9 rows_cut r"]);
    expect(warnings[0]).toMatchObject({
      severity: "info",
      rows: { shown: 4, limit: 10 },
    });
    expect(formatWarnings(slide([rows(4)]), "16x9", context)).toEqual([]);
    expect(formatWarnings(slide([rows(10, 8)]), "16x9", context)).toEqual([]);
    // As screens fit them: the count line takes a row's room (#948
    // review). At 4 × 3 two rows fit, one beside the count line.
    const small = { ...rows(10, 3), w: 4 };
    expect(formatWarnings(slide([small]), "16x9", context)[0]).toMatchObject({
      severity: "info",
      rows: { shown: 1, limit: 10 },
    });
    // Distinct combinations fit as screens fit them (last review of
    // #1021): two rows fit at 4 × 3, but not beside the note, so the count
    // line takes its place and a row.
    const two = { ...rows(2, 3), w: 4 };
    expect(formatWarnings(slide([two]), "16x9", context)).toEqual([]);
    expect(
      formatWarnings(slide([{ ...two, distinct: true }]), "16x9", context)[0],
    ).toMatchObject({ severity: "info", rows: { shown: 1, limit: 2 } });
    // Not even one row fits: attention.
    const tiny = { ...rows(1, 2), w: 4 };
    expect(formatWarnings(slide([tiny]), "16x9", context)).toContainEqual(
      expect.objectContaining({
        code: "rows_cut",
        severity: "attention",
        rows: { shown: 0, limit: 1 },
      }),
    );
  });

  it("rows_cut: a total with its split shows every group line (#784)", () => {
    const split = (lines: number, h = 4, w = 4): ReadabilityWidget => ({
      id: "s",
      type: "measure",
      x: 0,
      y: 0,
      w,
      h,
      label: "Downloads and user installs",
      rows: null,
      splitLines: lines,
    });
    // Two stores' lines under the total, in a third of a 16:9 slide's
    // upper half; a three-row band leaves no room for the smallest total.
    expect(formatWarnings(slide([split(2)]), "16x9", context)).toEqual([]);
    expect(
      codes(formatWarnings(slide([split(2, 3)]), "16x9", context)),
    ).toEqual(["16x9 rows_cut s"]);
    // Without data the check counts at most two lines, whatever the
    // limit: screens let lines past the room give way with "N of M".
    expect(formatWarnings(slide([split(20)]), "16x9", context)).toEqual([]);
    const warnings = formatWarnings(slide([split(20, 3)]), "16x9", context);
    expect(warnings[0]).toMatchObject({
      severity: "attention",
      rows: { limit: 2 },
    });
  });

  it("rows_cut: a total with its split counts its unit's words (#835)", () => {
    const split = (valueSuffix: string, w: number): ReadabilityWidget => ({
      id: "s",
      type: "measure",
      x: 0,
      y: 0,
      w,
      h: 4,
      label: "Installs per impression",
      rows: null,
      splitLines: 2,
      valueSuffix,
    });
    const cut = (suffix: string, w: number) =>
      formatWarnings(slide([split(suffix, w)]), "16x9", context).length > 0;
    // Some width fits the bare samples but not with a long unit after
    // every value: the check counts the unit, as screens draw it.
    const widths = [3, 4, 5, 6, 7, 8];
    const differs = widths.filter(
      (w) => !cut("", w) && cut(" Installationen/Impressionen", w),
    );
    expect(differs.length).toBeGreaterThan(0);
  });

  it("rows_cut: a measure table's narrow columns wrap their heads and rows (#768)", () => {
    const measure = (columns: string[] | null): ReadabilityWidget => ({
      id: "m",
      type: "measure",
      x: 0,
      y: 0,
      w: 4,
      h: 8,
      label: "Downloads",
      rows: 20,
      columns,
    });
    const shown = (columns: string[] | null) =>
      formatWarnings(slide([measure(columns)]), "16x9", context)[0]?.rows
        ?.shown;
    const open = shown(null)!;
    // One short column: one line per head and row, as without columns.
    expect(shown(["App"])).toBe(open);
    // Three columns in a third of the width: the long head takes three
    // lines and every row two (a store's name wraps).
    const narrow = shown(["App", "Store", "Downloads and user installs"])!;
    expect(narrow).toBeLessThan(open);
    expect(narrow).toBeGreaterThan(0);
  });

  it("rows_cut on a measure table is checked in every format's own layout", () => {
    const warnings = slideFormatWarnings(
      slide([
        {
          id: "m",
          type: "measure",
          x: 0,
          y: 0,
          w: 6,
          h: 4,
          label: "Downloads",
          rows: 20,
        },
      ]),
      context,
    );
    expect(Object.values(byFormat(warnings))).toEqual(
      SCREEN_FORMAT_KEYS.map(() => ["rows_cut m"]),
    );
  });

  it("rows_cut (info): a 3 × 3 status board lists five sources, then +N more", () => {
    const board = (rows: number): ReadabilityWidget => ({
      id: "s",
      type: "status",
      x: 0,
      y: 0,
      w: 3,
      h: 3,
      label: "Sources",
      rows,
    });
    expect(formatWarnings(slide([board(5)]), "16x9", context)).toEqual([]);
    const warnings = formatWarnings(slide([board(8)]), "16x9", context);
    expect(codes(warnings)).toEqual(["16x9 rows_cut s"]);
    // Four sources and "+4 more".
    expect(warnings[0]).toMatchObject({
      severity: "info",
      rows: { shown: 4, limit: 8 },
    });
    const at13 = { ...context, fontScale: 1.3 };
    expect(codes(formatWarnings(slide([board(4)]), "16x9", at13))).toEqual([
      "16x9 rows_cut s",
    ]);
    expect(formatWarnings(slide([board(3)]), "16x9", at13)).toEqual([]);
  });

  it("label_cut is checked on tables like on every type with a label", () => {
    const warnings = formatWarnings(
      slide([
        {
          id: "t",
          type: "table",
          x: 0,
          y: 0,
          w: 4,
          h: 6,
          label:
            "Durchschnittliche Bestellwerte aller Neukunden und Bestandskunden im Vergleichszeitraum",
          rows: 3,
        },
      ]),
      "16x9",
      context,
    );
    expect(codes(warnings)).toEqual(["16x9 label_cut t"]);
  });

  it("text_cut: text that fits the primary box overflows the narrower auto box", () => {
    const text = Array.from(
      { length: 7 },
      () =>
        "Alle Zahlen dieser Folie beziehen sich auf die letzten sieben Tage.",
    ).join("\n");
    const widgets: ReadabilityWidget[] = [
      {
        id: "t",
        type: "text",
        x: 0,
        y: 0,
        w: 12,
        h: 3,
        text,
        textSize: "body",
      },
    ];
    const warnings = byFormat(slideFormatWarnings(slide(widgets), context));
    expect(warnings["16x9"]).toEqual([]);
    expect(warnings["21x9"]).toEqual([]);
    // The width is the grid's in every format; only the line count differs.
    expect(warnings["3x4"]).toEqual(["text_cut t"]);
    expect(warnings["9x16"]).toEqual(["text_cut t"]);
  });

  it("text_cut: a text that does not fit even at body size", () => {
    const widgets: ReadabilityWidget[] = [
      {
        id: "t",
        type: "text",
        x: 0,
        y: 0,
        w: 2,
        h: 1,
        text: "A sentence much too long for a two by one box on any screen.",
        textSize: "display",
      },
    ];
    expect(
      SCREEN_FORMAT_KEYS.every((format) =>
        codes(formatWarnings(slide(widgets), format, context)).includes(
          `${format} text_cut t`,
        ),
      ),
    ).toBe(true);
  });

  it("clock_parts_hidden: a 2 × 1 clock with the long date and zone line (info)", () => {
    const clock = (w: number, h: number): ReadabilityWidget => ({
      id: "c",
      type: "clock",
      x: 0,
      y: 0,
      w,
      h,
      clock: { showDate: true, dateStyle: "long", zone: "Europe/Berlin" },
    });
    const small = formatWarnings(slide([clock(2, 1)]), "16x9", context);
    expect(codes(small)).toEqual(["16x9 clock_parts_hidden c"]);
    expect(small[0]!.severity).toBe("info");
    expect(
      codes(formatWarnings(slide([clock(3, 3)]), "16x9", context)),
    ).toEqual([]);
    // Without the options a time-only 2 × 1 clock hides nothing.
    expect(
      codes(
        formatWarnings(
          slide([
            {
              ...clock(2, 1),
              clock: { showDate: false, dateStyle: "short", zone: null },
            },
          ]),
          "16x9",
          context,
        ),
      ),
    ).toEqual([]);
  });

  it("continues: the number of pages when auto needs continuation pages", () => {
    // A full 16:9 slide of eight 3 × 2 metrics and a chart band.
    const widgets: ReadabilityWidget[] = [
      ...Array.from({ length: 8 }, (_, i) => ({
        id: `m${i}`,
        type: "metric" as const,
        x: (i % 4) * 3,
        y: Math.floor(i / 4) * 2,
        w: 3,
        h: 2,
        label: "Downloads",
      })),
      { id: "l", type: "line", x: 0, y: 4, w: 12, h: 4, label: "Trend" },
    ];
    const warnings = slideFormatWarnings(slide(widgets), context);
    const pages = (format: ScreenFormat) =>
      reflowSlide(widgets, "16x9", format).length;
    expect(pages("16x9")).toBe(1);
    expect(pages("3x4")).toBe(2);
    expect(codes(warnings)).toEqual(
      SCREEN_FORMAT_KEYS.filter((format) => pages(format) > 1).map(
        (format) => `${format} continues - ${pages(format)}`,
      ),
    );
    expect(warnings.every((warning) => warning.severity === "info")).toBe(true);
  });

  it("custom layouts: hidden, to review and too small widgets, and custom pages", () => {
    const widgets: ReadabilityWidget[] = [
      { id: "a", type: "metric", x: 0, y: 0, w: 3, h: 2, label: "Downloads" },
      { id: "b", type: "metric", x: 3, y: 0, w: 3, h: 2, label: "Proceeds" },
      { id: "c", type: "line", x: 0, y: 2, w: 6, h: 3, label: "Trend" },
      { id: "d", type: "clock", x: 6, y: 0, w: 2, h: 1 },
    ];
    const custom: CustomLayout = {
      pages: 2,
      placements: [
        {
          id: "a",
          page: 0,
          x: 0,
          y: 0,
          w: 3,
          h: 2,
          hidden: false,
          autoPlaced: false,
        },
        {
          id: "b",
          page: 0,
          x: 3,
          y: 0,
          w: 3,
          h: 2,
          hidden: false,
          autoPlaced: true,
        },
        // Stored below the line chart's 4 × 3 minimum (the server refuses
        // these on save; reported for completeness).
        {
          id: "c",
          page: 1,
          x: 0,
          y: 0,
          w: 3,
          h: 3,
          hidden: false,
          autoPlaced: false,
        },
        {
          id: "d",
          page: 0,
          x: 0,
          y: 2,
          w: 2,
          h: 1,
          hidden: true,
          autoPlaced: false,
        },
      ],
    };
    const warnings = formatWarnings(
      slide(widgets, { "9x16": custom }),
      "9x16",
      context,
    );
    expect(codes(warnings)).toEqual([
      "9x16 continues - 2",
      "9x16 widget_to_review b",
      // The clock comes before the chart in reading order.
      "9x16 widget_hidden d",
      "9x16 widget_too_small c",
    ]);
    expect(warnings.map((warning) => warning.severity)).toEqual([
      "info",
      "attention",
      "info",
      "attention",
    ]);
    // The custom layout is only the 9:16 one; the primary ignores layouts.
    expect(
      codes(
        formatWarnings(slide(widgets, { "16x9": custom }), "16x9", context),
      ),
    ).toEqual([]);
  });

  it("measures labels at the custom placement's size", () => {
    const label =
      "Registrierungen · Durchschnittliche Bestellwerte aller Neukunden";
    const widgets = halves(label);
    const wide: CustomLayout = {
      pages: 2,
      placements: [
        {
          id: "a",
          page: 0,
          x: 0,
          y: 0,
          w: 6,
          h: 2,
          hidden: false,
          autoPlaced: false,
        },
        {
          id: "b",
          page: 1,
          x: 0,
          y: 0,
          w: 6,
          h: 2,
          hidden: false,
          autoPlaced: false,
        },
      ],
    };
    expect(
      codes(formatWarnings(slide(widgets, { "9x16": wide }), "9x16", context)),
    ).toEqual(["9x16 continues - 2"]);
  });

  it("header_name_cut: a name that fits at 16:9 but not on narrow screens", () => {
    const name =
      "Unternehmenskennzahlen Vertrieb und Marketing Europa, Naher Osten und Afrika";
    const warnings = byFormat(
      slideFormatWarnings(slide([]), {
        ...context,
        dashboardName: name,
        logoAspect: 1,
      }),
    );
    expect(warnings).toEqual({
      "21x9": [],
      "16x9": [],
      "4x3": ["header_name_cut -"],
      "3x4": ["header_name_cut -"],
      "9x16": ["header_name_cut -"],
    });
    // Without the header nothing is checked.
    expect(
      slideFormatWarnings(slide([]), {
        ...context,
        dashboardName: name,
        showHeader: false,
      }),
    ).toEqual([]);
  });

  it("lists the header, then pages, then widgets in reading order", () => {
    const warnings = formatWarnings(
      slide([
        {
          id: "late",
          type: "metric",
          x: 6,
          y: 2,
          w: 6,
          h: 2,
          label: "x ".repeat(80),
        },
        {
          id: "early",
          type: "metric",
          x: 0,
          y: 0,
          w: 6,
          h: 2,
          label: "y ".repeat(80),
        },
      ]),
      "16x9",
      { ...context, dashboardName: "N".repeat(100) },
    );
    expect(codes(warnings)).toEqual([
      "16x9 header_name_cut -",
      "16x9 label_cut early",
      "16x9 label_cut late",
    ]);
  });

  it("every code has a severity", () => {
    expect(Object.keys(FORMAT_WARNING_SEVERITY).sort()).toEqual(
      [...FORMAT_WARNING_CODES].sort(),
    );
  });
});

describe("headerFit", () => {
  it("keeps short names on one line with the slide name", () => {
    for (const format of SCREEN_FORMAT_KEYS) {
      expect(
        headerFit({
          name: "Overview",
          slideName: "Sales",
          format,
          logoAspect: 1,
        }),
      ).toMatchObject({ nameLines: 1, showSlideName: true, fits: true });
    }
  });

  it("drops the slide name before the dashboard name wraps or is cut", () => {
    const name = "Unternehmenskennzahlen Vertrieb und Marketing Europa";
    expect(
      headerFit({ name, slideName: "Heute", format: "16x9", logoAspect: 1 }),
    ).toMatchObject({ nameLines: 1, showSlideName: true, fits: true });
    expect(
      headerFit({ name, slideName: "Heute", format: "4x3", logoAspect: 1 }),
    ).toMatchObject({ nameLines: 1, showSlideName: false, fits: true });
    // Narrow formats wrap the name to two lines before it would shrink.
    expect(
      headerFit({ name, slideName: "Heute", format: "9x16", logoAspect: 1 }),
    ).toMatchObject({
      nameLines: 2,
      maxNameLines: 2,
      showSlideName: false,
      fits: true,
    });
  });

  it("leaves out a slide name that repeats the dashboard name (#622)", () => {
    for (const format of SCREEN_FORMAT_KEYS) {
      expect(
        headerFit({
          name: "App-Portfolio",
          slideName: "App-Portfolio",
          format,
          logoAspect: null,
        }).showSlideName,
      ).toBe(false);
    }
    expect(
      headerFit({
        name: "App portfolio",
        slideName: " app Portfolio ",
        format: "16x9",
        logoAspect: null,
      }).showSlideName,
    ).toBe(false);
    expect(
      headerFit({
        name: "App portfolio",
        slideName: "App portfolio 2",
        format: "16x9",
        logoAspect: null,
      }).showSlideName,
    ).toBe(true);
  });

  it("compares names the same in every runtime locale (repeatsName)", () => {
    // A fixed locale: Turkish casing rules (I / ı) never decide.
    expect(repeatsName("INFO", "info")).toBe(true);
    expect(repeatsName(" App-Portfolio ", "app-portfolio")).toBe(true);
    expect(repeatsName("Café", "Cafe")).toBe(false);
    expect(repeatsName(null, "App")).toBe(false);
    expect(repeatsName("", "")).toBe(false);
  });

  it("takes the room of text beside the clock from the names (#649)", () => {
    const m = STUDIO_HEADER_METRICS;
    const input = {
      name: "A",
      slideName: null,
      format: "9x16",
      logoAspect: null,
    } as const;
    const note = "⚠ Offline – letzte Aktualisierung 12:00";
    expect(
      headerFit(input).width - headerFit({ ...input, meta: note }).width,
    ).toBeCloseTo(estimateTextWidth(note, m.meta) + m.clockSpace);
    expect(headerFit({ ...input, meta: null }).width).toBe(
      headerFit(input).width,
    );
  });

  it("counts the logo's width at its aspect ratio", () => {
    const m = STUDIO_HEADER_METRICS;
    const without = headerFit({
      name: "A",
      slideName: null,
      format: "16x9",
      logoAspect: null,
    });
    const wide = headerFit({
      name: "A",
      slideName: null,
      format: "16x9",
      logoAspect: 3,
    });
    expect(without.width - wide.width).toBeCloseTo(m.logo * 3 + m.gap);
    // A logo without a usable size counts as none.
    expect(
      headerFit({ name: "A", slideName: null, format: "16x9", logoAspect: 0 })
        .width,
    ).toBe(without.width);
    expect(without.width).toBeCloseTo(
      1920 -
        2 * m.padding -
        2 * m.gap -
        m.clockSpace -
        estimateTextWidth("12:00 PM", m.meta),
    );
  });
});

describe("textWidgetFit", () => {
  it("steps down from display to body before it overflows", () => {
    const placement = { x: 0, y: 0, w: 6, h: 2 };
    const fit = (text: string) =>
      textWidgetFit({
        text,
        size: "display",
        placement,
        fontScale: 1,
        showHeader: true,
      });
    expect(fit("Hi")).toMatchObject({ size: "display", overflow: false });
    expect(fit("A headline that needs several words")).toMatchObject({
      size: "heading",
      overflow: false,
    });
    expect(fit("word ".repeat(200)).overflow).toBe(true);
  });

  it("measures at the format's reference canvas", () => {
    const text = "word ".repeat(40);
    const at = (format: ScreenFormat) =>
      textWidgetFit({
        text,
        size: "body",
        placement: { x: 0, y: 0, w: 6, h: 2 },
        fontScale: 1,
        showHeader: true,
        format,
      }).overflow;
    // Six columns are half the 16:9 grid but all of the portrait one.
    expect(at("16x9")).toBe(true);
    expect(at("9x16")).toBe(false);
  });
});

describe("formatsNeedingAttention", () => {
  it("counts formats with an attention warning, widest first", () => {
    const warning = (format: ScreenFormat, severity: "attention" | "info") => ({
      format,
      severity,
    });
    expect(
      formatsNeedingAttention([
        {
          formatWarnings: [
            warning("9x16", "attention"),
            warning("3x4", "info"),
          ],
        },
        {
          formatWarnings: [
            warning("21x9", "attention"),
            warning("9x16", "attention"),
          ],
        },
        { formatWarnings: [] },
      ]),
    ).toEqual(["21x9", "9x16"]);
    expect(formatsNeedingAttention([])).toEqual([]);
  });
});
