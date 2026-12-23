import { describe, expect, it } from "vitest";

import { BUILTIN_THEMES, STUDIO_LIMITS } from "@netrics/domain";

import {
  initialStudioState,
  insertionIndex,
  reorderTarget,
  type StudioSlide,
} from "@/lib/studio-document";
import { renderI18n } from "@/lib/i18n/test-render";

import { AddWidgetMenu } from "../add-widget-menu";
import { SlideRail, rotationSeconds, rotationText } from "../slide-rail";

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const dark = BUILTIN_THEMES.netrics_dark.tokens;
const noop = () => undefined;

function slide(n: number, extra: Partial<StudioSlide> = {}): StudioSlide {
  return {
    id: ID(n),
    name: null,
    durationSeconds: null,
    enabled: true,
    background: null,
    logoImageId: null,
    scope: {},
    widgets: [],
    ...extra,
  };
}

describe("the rail's logic (web UI redesign, stage 5, Task 3)", () => {
  it("drops a slide in the gap under the pointer, counted before it is taken out", () => {
    const midpoints = [20, 60, 100];
    expect(insertionIndex(midpoints, 10)).toBe(0);
    expect(insertionIndex(midpoints, 59)).toBe(1);
    expect(insertionIndex(midpoints, 60)).toBe(2);
    expect(insertionIndex(midpoints, 500)).toBe(3);
    // From the first slide: the gap after the second is index 1.
    expect(reorderTarget(0, 2)).toBe(1);
    expect(reorderTarget(0, 3)).toBe(2);
    expect(reorderTarget(2, 0)).toBe(0);
    // Its own gaps leave it in place.
    expect(reorderTarget(1, 1)).toBe(1);
    expect(reorderTarget(1, 2)).toBe(1);
  });

  it("totals the visible slides with the default for those without their own", () => {
    const slides = [
      slide(1, { durationSeconds: 30 }),
      slide(2),
      slide(3, { enabled: false, durationSeconds: 600 }),
    ];
    expect(rotationSeconds(slides, 20)).toBe(50);
    expect(rotationSeconds(slides, Number.NaN)).toBe(30);
    expect(rotationText(3599, "en")).toBe("59 min 59 s");
    expect(rotationText(120, "de")).toBe(rotationText(120, "en"));
  });

  it(`offers no new slide past ${STUDIO_LIMITS.slides}, and says why`, () => {
    const rail = (count: number) =>
      renderI18n(
        <SlideRail
          slides={Array.from({ length: count }, (_, n) => slide(n + 1))}
          selectedSlideId={ID(1)}
          tokens={dark}
          defaultSeconds={20}
          slidesWithProblems={new Set()}
          dispatch={noop}
        />,
      );
    const add = (html: string) =>
      html.match(/<button[^>]*aria-label="Add slide"[^>]*>/)![0];
    expect(add(rail(STUDIO_LIMITS.slides - 1))).not.toContain("disabled");
    const full = add(rail(STUDIO_LIMITS.slides));
    expect(full).toContain('disabled=""');
    expect(full).toContain(`title="At most ${STUDIO_LIMITS.slides} slides"`);
  });

  it("says for each type that cannot be added its own reason", () => {
    const state = initialStudioState(
      {
        id: ID(1),
        name: "Overview",
        projectId: null,
        version: 1,
        createdAt: "2026-10-01T00:00:00.000Z",
        updatedAt: "2026-10-01T00:00:00.000Z",
        archivedAt: null,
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
        primaryFormat: "16x9",
        slides: [{ ...slide(2), position: 0, layouts: [], formatWarnings: [] }],
        tiles: [],
      },
      "en",
    );
    const html = renderI18n(
      <AddWidgetMenu
        document={state.draft}
        slide={state.draft.slides[0]!}
        metrics={[]}
        imageIds={[]}
        dispatch={noop}
      />,
    );
    const labels = [...html.matchAll(/aria-label="(Add [^"]*)"/g)].map(
      (match) => match[1],
    );
    // Each type its own reason, not the first one's.
    expect(labels).toEqual([
      "Add a widget",
      "Add metric (Add a connection with metrics first.)",
      "Add line chart (Add a connection with metrics first.)",
      "Add bar chart (No metric can be broken down yet.)",
      "Add image (Upload an image first (dashboard settings, Logo).)",
      "Add text",
      "Add clock",
      "Add table (No metric can be broken down yet.)",
      "Add status board",
      "Add comparison (Add a connection with metrics first.)",
      "Add countdown",
      "Add widget (Create a goal first (Goals page).)",
      "Add latest review (Connect App Store Connect first.)",
      "Add measure (Publish a model or add a table in Data &amp; measures first.)",
      "Add latest items (Publish a model with an image field first, for example from a custom API.)",
      "Add service status (Publish a model with a state field first, for example from Railway, Vercel or Hetzner Cloud.)",
      "Add rows (Publish a model or add a table in Data &amp; measures first.)",
    ]);
  });
});
