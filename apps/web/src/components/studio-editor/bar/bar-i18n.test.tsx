import { describe, expect, it, vi } from "vitest";
import type { Dashboard, DashboardWidget } from "@netrics/contracts";
import {
  createStudioReducer,
  documentProblems,
  initialStudioState,
} from "@/lib/studio-document";

// Dashboards and the Studio in English and German (#253, ADR 0016; web UI
// redesign, stage 5, Task 3: from studio-i18n.test.tsx, unchanged): what
// the bar and its banner say (announcements, problems). The bar's own
// words are in studio-bar.test.tsx, the banner's in studio-banner.test.tsx
// (Task 8).

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
}));

// Dashboards and the Studio in English and German (#253, ADR 0016).

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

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
  it("announces edits and finds problems in the editor's language", () => {
    const dashboard = {
      id: ID(1),
      workspaceId: ID(3),
      projectId: null,
      name: "",
      version: 1,
      settings: {
        showHeader: true,
        autoAdvance: true,
        defaultSlideSeconds: 20,
        transition: "fade",
        themeBuiltin: "netrics_dark",
        themeId: null,
        accentColor: null,
        logoImageId: null,
      },
      slides: [
        {
          id: ID(2),
          position: 0,
          name: null,
          durationSeconds: null,
          enabled: true,
          background: null,
          logoImageId: null,
          scope: {},
          widgets: [widget],
        },
      ],
    } as unknown as Dashboard;
    let n = 100;
    const reducer = createStudioReducer(() => ID(n++));
    const de = reducer(initialStudioState(dashboard, "de"), {
      type: "addSlide",
    });
    expect(de.announcement?.text).toBe("Folie 2 hinzugefügt.");
    const moved = reducer(de, {
      type: "nudgeWidget",
      widgetId: ID(11),
      dx: -1,
      dy: 0,
    });
    expect(moved.announcement?.text).toBe(
      "Metrik kann nicht weiter in diese Richtung.",
    );
    expect(documentProblems(de.draft, "de")[0]?.message).toBe(
      "Das Dashboard braucht einen Namen.",
    );
    const en = reducer(initialStudioState(dashboard, "en"), {
      type: "addSlide",
    });
    expect(en.announcement?.text).toBe("Slide 2 added.");
  });
});
