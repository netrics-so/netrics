// @vitest-environment jsdom
import { act, useReducer } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { Dashboard, DashboardWidget } from "@netrics/contracts";
import { STUDIO_LIMITS } from "@netrics/domain";

import { mountI18n } from "@/lib/i18n/test-render";
import type { Notice } from "@/lib/notify/notice-queue";
import {
  createStudioReducer,
  initialStudioState,
  insertionIndex,
  reorderTarget,
  type StudioAction,
  type StudioSlide,
  type StudioState,
} from "@/lib/studio-document";

import { useRemovalNoticeFor } from "../session/use-removal-notice";
import { SlideRail, rotationSeconds, rotationText } from "./slide-rail";
import {
  buttonNamed,
  click,
  descriptions,
  keyboardFocus,
  press,
  settle,
  stubLayout,
  tooltipText,
  waitFor,
} from "./test-dom";

// The slides rail (spec "The slides rail"): its head, the rows on the
// Studio's reducer, the keys (Alt+Arrow moves, Delete deletes with a
// notice and Undo, no question), and the rail's logic.

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const text = (n: number): DashboardWidget => ({
  type: "text",
  id: ID(100 + n),
  x: 0,
  y: 0,
  w: 4,
  h: 2,
  title: null,
  text: "Hello",
  options: { size: "body", align: "start" },
});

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

function dashboard(slides: StudioSlide[]): Dashboard {
  return {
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
    slides: slides.map((entry, position) => ({
      ...entry,
      position,
      layouts: [],
      formatWarnings: [],
    })),
    tiles: [],
  } as unknown as Dashboard;
}

let next = 1000;
const reducer = createStudioReducer(() => ID(next++));

/** The notices shown, as the shell's notify would show them. */
let shown: Notice[] = [];
const notify = (notice: Notice) => {
  shown.push(notice);
  return { update: () => {}, dismiss: () => {} };
};

/** The latest state the rail's editor holds, and its dispatch. */
let latest: StudioState | null = null;
let send: ((action: StudioAction) => void) | null = null;

/** The rail on the Studio's reducer, deleting as RailRegion does. */
function Editor({
  slides,
  problems = new Set(),
  counts,
}: {
  slides: StudioSlide[];
  problems?: ReadonlySet<string>;
  counts?: ReadonlyMap<string, number>;
}) {
  const [state, dispatch] = useReducer(reducer, slides, (initial) =>
    initialStudioState(dashboard(initial), "en"),
  );
  latest = state;
  send = dispatch;
  const removed = useRemovalNoticeFor(state, dispatch, notify);
  return (
    <SlideRail
      slides={state.draft.slides}
      selectedSlideId={state.selectedSlideId}
      colors={{ background: "#000", surface: "#111", border: "#222" }}
      primaryFormat="16x9"
      defaultSeconds={20}
      slidesWithProblems={problems}
      {...(counts ? { unreadableCounts: counts } : {})}
      dispatch={dispatch}
      onDelete={(slideId) => {
        dispatch({ type: "deleteSlide", slideId });
        removed({ text: "Slide deleted." });
      }}
      compact={false}
    />
  );
}

let unmount: (() => Promise<void>) | null = null;
async function mount(props: Parameters<typeof Editor>[0]) {
  ({ unmount } = await mountI18n(<Editor {...props} />));
}
beforeEach(() => {
  stubLayout();
  shown = [];
  latest = null;
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

/** The rows' buttons, in order. */
const rows = () =>
  [
    ...document.querySelectorAll<HTMLElement>(
      "ol > li > button:not([aria-haspopup])",
    ),
  ].map((button) => button.getAttribute("aria-label"));

describe("the slides rail", () => {
  it("names each row by position, name, seconds and marks, and the head counts the round", async () => {
    await mount({
      slides: [
        slide(2, { name: "Sales", widgets: [text(1)] }),
        slide(3, { enabled: false, durationSeconds: 45 }),
      ],
      problems: new Set([ID(2)]),
      counts: new Map([[ID(3), 2]]),
    });
    expect(rows()).toEqual([
      "1 of 2: Sales, 20 seconds, has problems",
      "2 of 2: Slide 2, 45 seconds, hidden on screens, 2 widgets cut off on TVs",
    ]);
    expect(document.querySelectorAll('[aria-current="true"]').length).toBe(1);
    // Only visible slides count: the hidden one's 45 s do not.
    expect(document.querySelector("h2")!.textContent).toBe("Slides");
    expect(document.body.textContent).toContain("2 · 20 s");
    // The keys are the list's description.
    expect(descriptions(document.querySelector("ol")!)[0]).toContain(
      "Alt plus Arrow Up or Down moves it",
    );
  });

  it("Add slide adds one after the selected; its tooltip counts the slides", async () => {
    await mount({ slides: [slide(2), slide(3)] });
    const add = buttonNamed("Add slide")!;
    await keyboardFocus(add);
    await waitFor(() => tooltipText() === "Add slide2 slides, 40 s a round");
    await click(add);
    expect(rows()).toHaveLength(3);
    expect(latest!.selectedSlideId).toBe(latest!.draft.slides[1]!.id);
  });

  it(`Add slide is disabled with its reason at ${STUDIO_LIMITS.slides}`, async () => {
    await mount({
      slides: Array.from({ length: STUDIO_LIMITS.slides }, (_, n) =>
        slide(n + 2),
      ),
    });
    const add = buttonNamed("Add slide")!;
    expect(add.getAttribute("aria-disabled")).toBe("true");
    expect(add.hasAttribute("disabled")).toBe(false);
    expect(descriptions(add)).toEqual([
      `A dashboard has at most ${STUDIO_LIMITS.slides} slides.`,
    ]);
    await click(add);
    expect(rows()).toHaveLength(STUDIO_LIMITS.slides);
    await keyboardFocus(add);
    expect(document.activeElement).toBe(add);
    await waitFor(
      () =>
        tooltipText()?.includes(
          `A dashboard has at most ${STUDIO_LIMITS.slides} slides.`,
        ) === true,
    );
  });

  it("Alt+ArrowUp on the first slide and Alt+ArrowDown on the last change nothing and announce nothing", async () => {
    await mount({ slides: [slide(2), slide(3), slide(4)] });
    const before = latest!;
    const [first, , last] = [
      ...document.querySelectorAll<HTMLElement>(
        "ol > li > button:not([aria-haspopup])",
      ),
    ];
    first!.focus();
    await press("ArrowUp", { altKey: true }, first!);
    last!.focus();
    await press("ArrowDown", { altKey: true }, last!);
    expect(latest!.draft).toBe(before.draft);
    expect(latest!.announcement).toBe(before.announcement);
    expect(latest!.revision).toBe(before.revision);
    // Inside the list it moves, and says so.
    await press("ArrowDown", { altKey: true }, first!);
    expect(latest!.draft.slides.map((entry) => entry.id)).toEqual([
      ID(3),
      ID(2),
      ID(4),
    ]);
    expect(latest!.announcement?.text).toBe(
      "Slide 1 moved to position 2 of 3.",
    );
  });

  it("Delete removes the slide, notifies with Undo, and moves the focus to the next row", async () => {
    await mount({
      slides: [slide(2, { name: "A" }), slide(3, { name: "B" }), slide(4)],
    });
    const second = buttonNamed("2 of 3: B, 20 seconds")!;
    second.focus();
    await press("Delete", {}, second);
    expect(rows()).toEqual([
      "1 of 2: A, 20 seconds",
      "2 of 2: Slide 2, 20 seconds",
    ]);
    // No question: the notice offers Undo.
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
    await waitFor(() => shown.length === 1);
    expect(shown[0]!.title).toBe("Slide deleted.");
    expect(shown[0]!.action?.label).toBe("Undo");
    await waitFor(
      () =>
        document.activeElement === buttonNamed("2 of 2: Slide 2, 20 seconds"),
    );
    // Undo brings exactly that slide back.
    shown[0]!.action!.onAction();
    await waitFor(() => rows().length === 3);
    expect(rows()[1]).toBe("2 of 3: B, 20 seconds");
  });

  it("a deletion the reducer refused (a save running) leaves no focus behind for a later change", async () => {
    await mount({
      slides: [slide(2, { name: "A" }), slide(3, { name: "B" }), slide(4)],
    });
    await act(async () => send!({ type: "freeze", frozen: true }));
    const second = buttonNamed("2 of 3: B, 20 seconds")!;
    second.focus();
    await press("Delete", {}, second);
    expect(rows()).toHaveLength(3);
    await act(async () => send!({ type: "freeze", frozen: false }));
    // The person works elsewhere; a slide goes another way (Undo of its
    // addition, say).
    const field = document.createElement("input");
    document.body.append(field);
    field.focus();
    await act(async () =>
      send!({ type: "deleteSlide", slideId: latest!.draft.slides[2]!.id }),
    );
    await settle(20);
    expect(rows()).toHaveLength(2);
    expect(document.activeElement).toBe(field);
  });

  it("Backspace on the last row deletes it and the focus goes to the row now last", async () => {
    await mount({ slides: [slide(2, { name: "A" }), slide(3, { name: "B" })] });
    const last = buttonNamed("2 of 2: B, 20 seconds")!;
    last.focus();
    await press("Backspace", {}, last);
    expect(rows()).toEqual(["1 of 1: A, 20 seconds"]);
    await waitFor(
      () => document.activeElement === buttonNamed("1 of 1: A, 20 seconds"),
    );
    // The first deletion's notice, before the next key.
    await waitFor(() => shown.length === 1);
    // The last slide stays: no deletion, no second notice.
    await press("Delete", {}, document.activeElement);
    expect(rows()).toHaveLength(1);
    await settle(20);
    expect(shown).toHaveLength(1);
  });
});

describe("the rail's logic", () => {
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
    expect(rotationText(20, "en")).toBe("20 s");
    expect(rotationText(90, "en")).toBe("1 min 30 s");
    expect(rotationText(120, "en")).toBe("2 min");
    expect(rotationText(Number.NaN, "en")).toBe("0 s");
    expect(rotationText(3599, "en")).toBe("59 min 59 s");
    expect(rotationText(120, "de")).toBe(rotationText(120, "en"));
  });
});
