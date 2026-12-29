// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { DashboardWidget } from "@netrics/contracts";
import { BUILTIN_THEMES, type Locale } from "@netrics/domain";

import { mountI18n } from "@/lib/i18n/test-render";

import { SlideRail } from "./slide-rail";
import { buttonNamed, stubLayout } from "./test-dom";

// Dashboards and the Studio in English and German (#253, ADR 0016; web UI
// redesign, stage 5, Task 10): the slides rail by its roles and names.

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

let unmount: (() => Promise<void>) | null = null;
beforeEach(stubLayout);
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

async function rail(locale: Locale) {
  ({ unmount } = await mountI18n(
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
      colors={dark}
      primaryFormat="16x9"
      defaultSeconds={20}
      slidesWithProblems={new Set([ID(2)])}
      unreadableCounts={new Map([[ID(2), 2]])}
      dispatch={noop}
      onDelete={noop}
      compact={false}
    />,
    locale,
  ));
}

describe("the Studio in German", () => {
  it("labels the slides rail", async () => {
    await rail("en");
    expect(
      buttonNamed(
        "1 of 1: Slide 1, 20 seconds, hidden on screens, has problems, 2 widgets cut off on TVs",
      ),
    ).not.toBeNull();
    await unmount?.();
    unmount = null;

    await rail("de");
    expect(document.querySelector("h2")!.textContent).toBe("Folien");
    expect(buttonNamed("Folie hinzufügen")).not.toBeNull();
    expect(buttonNamed("Aktionen für Folie 1")).not.toBeNull();
    const row = buttonNamed(
      "1 von 1: Folie 1, 20 Sekunden, auf Bildschirmen ausgeblendet, hat Probleme, 2 Widgets auf TVs abgeschnitten",
    )!;
    expect(row.textContent).toContain("Ausgeblendet");
    expect(row.textContent).toContain("Prüfen");
    expect(row.textContent).toContain("2 abgeschnitten");
    expect(
      document.getElementById(
        document.querySelector("ol")!.getAttribute("aria-describedby")!,
      )!.textContent,
    ).toContain("Umschalt plus F10");
  });
});

describe("#1462", () => {
  it("the German Add widget label has a soft hyphen after hinzu", async () => {
    const { studioDe } = await import("@/messages/studio/de");
    const { addMenu, stage } = studioDe.studio;
    // In the 88 px rail it breaks at the syllable, with a hyphen, never
    // before its last letter; wider, it reads as one word.
    for (const label of [addMenu.add, addMenu.group, stage.addWidget]) {
      expect(label).toBe("Widget hinzu­fügen");
      expect(label.replace(/­/g, "")).toBe("Widget hinzufügen");
    }
  });
});
