import { describe, expect, it, vi } from "vitest";
import type { Locale } from "@netrics/domain";
import { MetricWidgetView } from "@/components/studio/metric-widget";
import { TileView } from "@/components/tile-view";
import { renderI18n } from "@/lib/i18n/test-render";

// Dashboards and the Studio in English and German (#253, ADR 0016; web UI
// redesign, stage 5, Task 3: from studio-i18n.test.tsx, unchanged): the
// canvas's widgets.

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
}));

const series = [10, 14, 12, 18, 22, 21, 25].map((value, index) => ({
  bucket: `2026-09-${String(index + 20)}T00:00:00.000Z`,
  value,
}));

function metricWidget(locale: Locale) {
  return renderI18n(
    <MetricWidgetView
      label="Downloads · Wurfel"
      period="last_7_days"
      aggregation="sum"
      metric={{ kind: "counter", granularity: "day", better: "higher" }}
      reading={{
        value: 12_900,
        unit: "count",
        delta: 1_234.5,
        ratio: 0.034,
        series,
        timeZone: "UTC",
      }}
      notice={null}
      source={null}
      placement={{ x: 0, y: 0, w: 6, h: 4 }}
      showHeader
      fontScale={1}
      options={{ showSparkline: true, showChange: true }}
    />,
    locale,
  );
}

describe("widgets in German", () => {
  it("label periods and comparisons and format numbers in the language", () => {
    const en = metricWidget("en");
    expect(en).toContain("Last 7 days · Total");
    expect(en).toContain(">12.9K</p>");
    expect(en).toContain("vs previous 7 days");

    const de = metricWidget("de");
    expect(de).toContain("Letzte 7 Tage · Summe");
    expect(de).toContain(">12,9 Tsd.</p>");
    expect(de).toContain("+3,4%");
    expect(de).toContain("vs. vorherige 7 Tage");
    expect(de).toContain('aria-label="Verlauf von 10 bis 25, zuletzt 25');
    expect(de).not.toContain("Last 7 days");
  });

  it("word a tile without data", () => {
    const tile = (locale: Locale) =>
      renderI18n(
        <TileView
          label="Clicks"
          period="today"
          aggregation="sum"
          reading={{
            value: 1234.5,
            unit: "seconds",
            delta: null,
            ratio: null,
            series: [],
            timeZone: "UTC",
          }}
          fallback={null}
          footer={null}
        />,
        locale,
      );
    expect(tile("en")).toContain("No data to compare vs yesterday");
    expect(tile("de")).toContain("Keine Daten zum Vergleich (vs. gestern)");
    expect(tile("de")).toContain("1.235");
  });
});
