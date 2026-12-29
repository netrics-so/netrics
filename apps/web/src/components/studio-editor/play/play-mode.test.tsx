// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BUILTIN_THEMES } from "@netrics/domain";

import { mountI18n } from "@/lib/i18n/test-render";
import type { StudioDocument, StudioSlide } from "@/lib/studio-document";
import type { StudioEnv } from "@/lib/studio-widgets";
import { studioEn } from "@/messages/studio/en";

import { PlayMode, TAP_CLICK_MS } from "./play-mode";

// Play (ADR 0015 section 9; spec "Play"; web UI redesign, stage 5, Tasks 3
// and 19): the draft's rotation as a screen runs it, in a chrome dialog
// that holds the untouched player (`.play-mode`) and, beside it, the
// controls; the keys step, pause and end it, and the position line counts
// the slides screens show.

const t = studioEn.studio.play;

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

/** Whether the window asks for reduced motion in this case. */
let reducedMotion = false;
beforeEach(() => {
  reducedMotion = false;
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("prefers-reduced-motion") && reducedMotion,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }));
});

let view: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await view?.unmount();
  view = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.document.body.innerHTML = "";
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
/** The player's root (a tap lands on the player). */
const root = () => window.document.querySelector<HTMLElement>(".play-mode")!;
const position = () =>
  window.document.querySelector('[role="dialog"] [aria-live="polite"]')!
    .textContent;
const press = (key: string, target: Element = dialog()) =>
  act(async () => {
    target.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    );
  });
/** A button's accessible name: its label, or its text read out. */
function nameOf(button: HTMLElement): string {
  const label = button.getAttribute("aria-label");
  if (label !== null) return label;
  const copy = button.cloneNode(true) as HTMLElement;
  for (const hidden of copy.querySelectorAll('[aria-hidden="true"]'))
    hidden.remove();
  return copy.textContent?.trim() ?? "";
}
/** A control by its accessible name. */
const control = (name: string) =>
  [...window.document.querySelectorAll("button")].find(
    (entry) => nameOf(entry) === name,
  );
const controls = () =>
  window.document.querySelector<HTMLElement>(
    `[role="group"][aria-label="${t.controls}"]`,
  )!;
/** The description a button's reason gives it. */
const reasonOf = (button: HTMLElement) =>
  (button.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => window.document.getElementById(id)?.textContent ?? "")
    .join(" ");

describe("Play", () => {
  it(".play-mode holds .play-stage and the player, and the controls are outside .play-mode", async () => {
    await play(document_([slide(1), slide(2)]));
    const layer = dialog();
    expect(layer.getAttribute("aria-modal")).toBe("true");
    expect(layer.getAttribute("aria-label")).toBe("Playing Overview");
    // The dialog is chrome: the surface root is its child, not itself.
    expect(layer.classList.contains("play-mode")).toBe(false);
    const root = layer.querySelector(":scope > .play-mode")!;
    expect(root).not.toBeNull();
    expect([...root.children].map((child) => child.className)).toEqual([
      "play-stage",
    ]);
    expect(root.querySelector(".play-stage > .slide-player")).not.toBeNull();
    // The controls: a sibling of the root, nothing of them inside it.
    expect(controls().parentElement).toBe(layer);
    expect(root.contains(controls())).toBe(false);
    expect(root.querySelector("button, [aria-live]")).toBeNull();
    expect(controls().contains(control(t.next)!)).toBe(true);
    expect(controls().contains(control(t.exit)!)).toBe(true);
  });

  it("counts the slides screens show, from the one selected", async () => {
    await play(document_([slide(1), slide(2, false), slide(3)]), ID(3));
    expect(position()).toBe("Slide 2 of 2");
  });

  it("arrows step, Space pauses, Escape exits", async () => {
    await play(document_([slide(1), slide(2)]));
    expect(position()).toBe("Slide 1 of 2");
    await press("ArrowRight");
    expect(position()).toBe("Slide 2 of 2");
    await press("ArrowLeft");
    expect(position()).toBe("Slide 1 of 2");
    await press(" ");
    expect(position()).toBe("Slide 1 of 2 · paused");
    expect(control(t.resume)).toBeDefined();
    expect(control(t.pause)).toBeUndefined();
    await press(" ");
    expect(position()).toBe("Slide 1 of 2");
    expect(closed).toBe(0);
    await press("Escape");
    expect(closed).toBe(1);
  });

  it("the keys still work once the focus fell out with a slide's widget", async () => {
    // A widget of the slide had the focus; the slide changed and took it
    // along: the body has the focus now, and the keys still play.
    await play(document_([slide(1), slide(2)]));
    const body = window.document.body;
    await press("ArrowRight", body);
    expect(position()).toBe("Slide 2 of 2");
    await press(" ", body);
    expect(position()).toBe("Slide 2 of 2 · paused");
    expect(window.document.activeElement).toBe(dialog());
    await press("Escape", body);
    expect(closed).toBe(1);
  });

  it("the controls step, pause and exit by click", async () => {
    await play(document_([slide(1), slide(2)]));
    await act(async () => control(t.next)!.click());
    expect(position()).toBe("Slide 2 of 2");
    await act(async () => control(t.previous)!.click());
    expect(position()).toBe("Slide 1 of 2");
    await act(async () => control(t.pause)!.click());
    expect(position()).toBe("Slide 1 of 2 · paused");
    await act(async () => control(t.exit)!.click());
    expect(closed).toBe(1);
  });

  it("Space on a focused control presses that control only", async () => {
    await play(document_([slide(1), slide(2)]));
    await press(" ", control(t.next)!);
    expect(position()).toBe("Slide 1 of 2");
  });

  it("Next is disabled with its reason when one slide shows", async () => {
    await play(document_([slide(1), slide(2)], false));
    expect(position()).toBe("Slide 1 of 1");
    for (const name of [t.next, t.previous, t.pause]) {
      const button = control(name)!;
      // Disabled with a reason: it keeps its focus (aria-disabled).
      expect(button.getAttribute("aria-disabled"), name).toBe("true");
      expect(reasonOf(button), name).toContain(t.onlyOne);
    }
    await act(async () => control(t.next)!.click());
    await press(" ");
    // One slide: nothing to step or pause.
    expect(position()).toBe("Slide 1 of 1");
  });

  it("says when every slide is hidden", async () => {
    await play(document_([slide(1, false)]));
    expect(position()).toBe("");
    expect(window.document.querySelector(".play-empty")?.textContent).toBe(
      t.allHidden,
    );
    expect(window.document.querySelector(".play-mode .play-empty")).not.toBe(
      null,
    );
    expect(reasonOf(control(t.next)!)).toContain(t.noneShown);
  });

  it("the controls fade 3 s after the opening and return on a pointer move", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await play(document_([slide(1), slide(2)]));
    expect(controls().hasAttribute("data-hidden")).toBe(false);
    await act(async () => vi.advanceTimersByTime(3_000));
    expect(controls().hasAttribute("data-hidden")).toBe(true);
    // Still read out and reachable by Tab while faded.
    expect(position()).toBe("Slide 1 of 2");
    await act(async () => {
      dialog().dispatchEvent(new Event("pointermove", { bubbles: true }));
    });
    expect(controls().hasAttribute("data-hidden")).toBe(false);
  });

  /** A pointer event of `type` (jsdom has no PointerEvent). */
  const pointer = (
    type: string,
    target: Element,
    pointerType = "touch",
    relatedTarget: Element | null = null,
  ) =>
    act(async () => {
      const event = new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        relatedTarget,
      });
      Object.defineProperty(event, "pointerType", { value: pointerType });
      target.dispatchEvent(event);
    });

  /**
   * The 3 s pass and the fade ends: the bar is hidden, then done fading
   * (jsdom draws no transition: it ends at once).
   */
  const fadeOut = async () => {
    await act(async () => vi.advanceTimersByTime(3_000));
    await act(async () => vi.advanceTimersByTime(0));
  };

  it("a tap shows the faded controls again", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await play(document_([slide(1), slide(2)]));
    await act(async () => vi.advanceTimersByTime(3_000));
    expect(controls().hasAttribute("data-hidden")).toBe(true);
    // A tap that does not move: pointerdown, no pointermove.
    await pointer("pointerdown", root());
    expect(controls().hasAttribute("data-hidden")).toBe(false);
  });

  it("the first tap on the faded bar only shows it: the control under the finger does nothing", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await play(document_([slide(1), slide(2)]));
    await fadeOut();
    const next = control(t.next)!;
    await pointer("pointerdown", next);
    await act(async () => next.click());
    expect(position()).toBe("Slide 1 of 2");
    expect(controls().hasAttribute("data-hidden")).toBe(false);
    // Shown, the next tap is Next's.
    await pointer("pointerdown", next);
    await act(async () => next.click());
    expect(position()).toBe("Slide 2 of 2");
  });

  it("a tap the faded bar did not take (it takes no pointer) only shows it, whatever it lands on", async () => {
    // In a browser the faded bar takes no pointer: the press lands on the
    // player, and the tap's click on the control now shown under the
    // finger.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await play(document_([slide(1), slide(2)]));
    await fadeOut();
    const next = control(t.next)!;
    await pointer("pointerdown", root());
    await act(async () => next.click());
    expect(position()).toBe("Slide 1 of 2");
    // A tap on the player (its click there) leaves the next tap alone.
    await fadeOut();
    await pointer("pointerdown", root());
    await act(async () => root().click());
    await act(async () => next.click());
    expect(position()).toBe("Slide 2 of 2");
  });

  it("a swipe clears the swallowed-tap flag: a later click is the control's", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await play(document_([slide(1), slide(2)]));
    const next = control(t.next)!;
    // A press on the faded bar that the system takes over (a scroll):
    // cancelled, no click.
    await fadeOut();
    await pointer("pointerdown", root());
    await pointer("pointercancel", root());
    await act(async () => next.click());
    expect(position()).toBe("Slide 2 of 2");
    // A swipe that ends without a click: the press's click never comes,
    // and a click after it is the control's.
    await fadeOut();
    await pointer("pointerdown", root());
    await pointer("pointermove", root());
    await pointer("pointerup", root());
    await act(async () => vi.advanceTimersByTime(TAP_CLICK_MS));
    await act(async () => control(t.previous)!.click());
    expect(position()).toBe("Slide 1 of 2");
  });

  it("a tap's click that follows its press late is still only the reveal", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await play(document_([slide(1), slide(2)]));
    await fadeOut();
    const next = control(t.next)!;
    await pointer("pointerdown", root());
    await pointer("pointerup", root());
    // A touch tap's click can come in a later task than its pointerup.
    await act(async () => vi.advanceTimersByTime(TAP_CLICK_MS - 100));
    await act(async () => next.click());
    expect(position()).toBe("Slide 1 of 2");
  });

  it("a tap during the fade is not swallowed: the control still in sight runs", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await play(document_([slide(1), slide(2)]));
    // The bar's fade as the browser draws it (duration-base).
    controls().style.transitionDuration = "250ms";
    await act(async () => vi.advanceTimersByTime(3_000));
    expect(controls().hasAttribute("data-hidden")).toBe(true);
    // Still fading: it takes the pointer, and the tap is Next's.
    expect(controls().hasAttribute("data-faded")).toBe(false);
    const next = control(t.next)!;
    await pointer("pointerdown", next);
    await pointer("pointerup", next);
    await act(async () => next.click());
    expect(position()).toBe("Slide 2 of 2");
    // Faded out after the fade: it takes no pointer, a tap only shows it.
    await act(async () => vi.advanceTimersByTime(3_000));
    expect(controls().hasAttribute("data-faded")).toBe(false);
    await act(async () => vi.advanceTimersByTime(250));
    expect(controls().hasAttribute("data-faded")).toBe(true);
    await pointer("pointerdown", root());
    await act(async () => control(t.previous)!.click());
    expect(position()).toBe("Slide 2 of 2");
    expect(controls().hasAttribute("data-faded")).toBe(false);
  });

  it("after a tap on a control (Android focuses it) the controls hide again", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await play(document_([slide(1), slide(2)]));
    const next = control(t.next)!;
    // Android's tap: the press, the focus on the button, its click.
    await pointer("pointerdown", next);
    await act(async () => next.focus());
    await pointer("pointerup", next);
    await act(async () => {
      next.dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }),
      );
    });
    expect(position()).toBe("Slide 2 of 2");
    // The focus left the controls for the layer: nothing holds the bar.
    expect(window.document.activeElement).toBe(dialog());
    await act(async () => vi.advanceTimersByTime(3_000));
    expect(controls().hasAttribute("data-hidden")).toBe(true);
  });

  it("a click by the mouse or a key on a control keeps the focus there", async () => {
    await play(document_([slide(1), slide(2)]));
    const next = control(t.next)!;
    await pointer("pointerdown", next, "mouse");
    await act(async () => next.focus());
    await act(async () => {
      next.dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }),
      );
    });
    expect(window.document.activeElement).toBe(next);
    // A tap, then Enter: the key's click (detail 0) keeps it too.
    await pointer("pointerdown", next, "touch");
    await act(async () => next.focus());
    await press("Enter", next);
    await act(async () => {
      next.dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true, detail: 0 }),
      );
    });
    expect(window.document.activeElement).toBe(next);
  });

  it("a key shows the faded controls again", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await play(document_([slide(1), slide(2)]));
    await act(async () => vi.advanceTimersByTime(3_000));
    await press("Shift");
    expect(controls().hasAttribute("data-hidden")).toBe(false);
  });

  it("the controls stay while the pointer rests on them", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await play(document_([slide(1), slide(2)]));
    // React derives enter from the "out" of what the pointer left.
    await pointer("pointerout", dialog(), "mouse", control(t.next)!);
    await act(async () => vi.advanceTimersByTime(10_000));
    expect(controls().hasAttribute("data-hidden")).toBe(false);
    // Off them, the bar fades 3 s later.
    await pointer("pointerout", control(t.next)!, "mouse", root());
    await act(async () => vi.advanceTimersByTime(3_000));
    expect(controls().hasAttribute("data-hidden")).toBe(true);
  });

  it("a disabled control's reason is drawn inside the layer (full screen shows only it)", async () => {
    await play(document_([slide(1), slide(2)], false));
    const next = control(t.next)!;
    await act(async () => {
      next.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          bubbles: true,
          cancelable: true,
        }),
      );
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    const tip = window.document.querySelector('[data-slot="tooltip-content"]');
    expect(tip?.textContent).toContain(t.onlyOne);
    expect(dialog().contains(tip)).toBe(true);
  });

  it("the controls stay while they hold the focus", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await play(document_([slide(1), slide(2)]));
    await act(async () => control(t.next)!.focus());
    await act(async () => vi.advanceTimersByTime(10_000));
    expect(controls().hasAttribute("data-hidden")).toBe(false);
  });

  it("the controls stay with reduced motion", async () => {
    reducedMotion = true;
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await play(document_([slide(1), slide(2)]));
    await act(async () => vi.advanceTimersByTime(10_000));
    expect(controls().hasAttribute("data-hidden")).toBe(false);
  });

  it("everything behind it is inert while it is open, and the focus returns", async () => {
    const behind = window.document.createElement("button");
    behind.textContent = "Play";
    window.document.body.append(behind);
    behind.focus();
    await play(document_([slide(1), slide(2)]));
    expect(behind.hasAttribute("inert")).toBe(true);
    expect(window.document.activeElement).toBe(dialog());
    await view!.unmount();
    view = null;
    expect(behind.hasAttribute("inert")).toBe(false);
    expect(window.document.activeElement).toBe(behind);
  });
});
