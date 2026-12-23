import { describe, expect, it, vi } from "vitest";
import type { DashboardWidget } from "@netrics/contracts";
import { BUILTIN_THEMES, type Locale } from "@netrics/domain";
import { renderI18n } from "@/lib/i18n/test-render";
import { SlideRail } from "../slide-rail";

// Dashboards and the Studio in English and German (#253, ADR 0016; web UI
// redesign, stage 5, Task 3: from studio-i18n.test.tsx, unchanged): the
// slide rail.

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
}));

// Dashboards and the Studio in English and German (#253, ADR 0016).

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const noop = () => undefined;

const dark = BUILTIN_THEMES.netrics_dark.tokens;

const widget: DashboardWidget = {
  type: "metric",
  id: ID(11),
  x: 0,
  y: 0,
  w: 4,
  h: 3,
  title: null,
  connectionId: ID(9),
  metricKey: "downloads",
  aggregation: "sum",
  period: "last_30_days",
  dimensions: {},
  displayCurrency: null,
  resourceName: null,
  allResourcesName: "Alle Apps",
  options: { showSparkline: true, showChange: false },
};

describe("the Studio in German", () => {
  it("labels the slide rail", () => {
    const rail = (locale: Locale) =>
      renderI18n(
        <SlideRail
          slides={[
            {
              id: ID(2),
              name: null,
              durationSeconds: null,
              enabled: false,
              background: null,
              logoImageId: null,
              scope: {},
              widgets: [widget],
            },
          ]}
          selectedSlideId={ID(2)}
          tokens={dark}
          defaultSeconds={20}
          slidesWithProblems={new Set([ID(2)])}
          unreadableCounts={new Map([[ID(2), 2]])}
          dispatch={noop}
        />,
        locale,
      );
    const en = rail("en");
    expect(en).toContain(
      'aria-label="1 of 1: Slide 1, 20 seconds, hidden on screens, has problems, 2 widgets cut off on TVs"',
    );
    const de = rail("de");
    expect(de).toContain(">Folien</h2>");
    expect(de).toContain('aria-label="Folie hinzufügen"');
    expect(de).toContain(
      'aria-label="1 von 1: Folie 1, 20 Sekunden, auf Bildschirmen ausgeblendet, hat Probleme, 2 Widgets auf TVs abgeschnitten"',
    );
    expect(de).toContain("2 Widgets abgeschnitten");
  });
});
