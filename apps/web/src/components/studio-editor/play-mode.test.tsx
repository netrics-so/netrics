// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { BUILTIN_THEMES } from "@netrics/domain";

import { mountI18n } from "@/lib/i18n/test-render";
import type { StudioDocument, StudioSlide } from "@/lib/studio-document";
import type { StudioEnv } from "@/lib/studio-widgets";

import { PlayMode } from "./play-mode";

// Play (ADR 0015 section 9; web UI redesign, stage 5, Task 3): the draft's
// rotation as a screen runs it; the keys step, pause and end it, and the
// position line counts the slides screens show.

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const slide = (n: number, enabled = true): StudioSlide => ({
  id: ID(n),
  name: `Slide ${n}`,
  durationSeconds: null,
  enabled,
  background: null,
  logoImageId: null,
  scope: {},
  widgets: [],
});
const document_ = (
  slides: StudioSlide[],
  autoAdvance = true,
): StudioDocument => ({
  name: "Overview",
  projectId: null,
  primaryFormat: "16x9",
  settings: {
    showHeader: true,
    autoAdvance,
    defaultSlideSeconds: 20,
    transition: "none",
    themeBuiltin: "netrics_dark",
    themeId: null,
    accentColor: null,
    logoImageId: null,
  },
  slides,
});
const env: StudioEnv = {
  workspaceId: ID(3),
  timeZone: "Europe/Berlin",
  fontScale: 1,
  showHeader: true,
  metrics: new Map(),
  connections: {},
  images: new Map(),
};

beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
});

let view: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await view?.unmount();
  view = null;
});

let closed = 0;
async function play(document: StudioDocument, start = ID(1)) {
  closed = 0;
  view = await mountI18n(
    <PlayMode
      document={document}
      tokens={BUILTIN_THEMES.netrics_dark.tokens}
      env={env}
      startSlideId={start}
      onClose={() => (closed += 1)}
    />,
  );
}
const dialog = () =>
  window.document.querySelector<HTMLElement>('[role="dialog"]')!;
const position = () =>
  window.document.querySelector('[role="dialog"] [aria-live="polite"]')!
    .textContent;
const press = (key: string) =>
  act(async () => {
    dialog().dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    );
  });
const button = (name: string) =>
  [...window.document.querySelectorAll("button")].find(
    (entry) => entry.textContent === name,
  )!;

describe("Play", () => {
  it("counts the slides screens show, from the one selected", async () => {
    await play(document_([slide(1), slide(2, false), slide(3)]), ID(3));
    expect(dialog().getAttribute("aria-label")).toBe("Playing Overview");
    expect(position()).toBe("Slide 2 of 2");
  });

  it("arrows step, Space pauses and resumes, Escape ends", async () => {
    await play(document_([slide(1), slide(2)]));
    expect(position()).toBe("Slide 1 of 2");
    await press("ArrowRight");
    expect(position()).toBe("Slide 2 of 2");
    await press("ArrowLeft");
    expect(position()).toBe("Slide 1 of 2");
    await press(" ");
    expect(position()).toBe("Slide 1 of 2 · paused");
    expect(button("Resume")).toBeDefined();
    await press(" ");
    expect(position()).toBe("Slide 1 of 2");
    expect(closed).toBe(0);
    await press("Escape");
    expect(closed).toBe(1);
  });

  it("without auto-advance a screen shows the first slide only", async () => {
    await play(document_([slide(1), slide(2)], false));
    expect(position()).toBe("Slide 1 of 1");
    expect(button("Pause").hasAttribute("disabled")).toBe(true);
    await press(" ");
    // One slide: nothing to pause.
    expect(position()).toBe("Slide 1 of 1");
  });

  it("says when every slide is hidden", async () => {
    await play(document_([slide(1, false)]));
    expect(position()).toBe("");
    expect(window.document.querySelector(".play-empty")?.textContent).toBe(
      "Every slide is hidden. Show at least one slide on screens to play the dashboard.",
    );
  });
});
