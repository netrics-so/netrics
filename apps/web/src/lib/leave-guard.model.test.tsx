// @vitest-environment jsdom
import { act, useEffect, useState, useSyncExternalStore } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  useFlyoutParam,
  type FlyoutParam,
} from "@/components/page/use-flyout-param";
import { mountI18n } from "@/lib/i18n/test-render";

import {
  LeaveGuardLayer,
  pushPageState,
  releaseHistoryGuard,
  replacePageState,
  subscribePageState,
  useLeaveGuard,
} from "./leave-guard";

/*
 * The Back guard as a state machine (fix round 1): seeded, bounded random
 * sequences of page-state pushes, in-place writes, a guarded layer (a
 * flyout that is URL state, useFlyoutParam) opened and closed clean or
 * dirty, saves, Back, Forward, Stay and Leave, over a page editor with
 * its own unsaved work. After every step two invariants hold:
 *
 * 1. Unsaved work is never lost without a question: the editor is not
 *    left and the flyout is not closed while their work is unsaved,
 *    unless Leave was chosen for it.
 * 2. After Leave the reader is really off the dirty thing: off the
 *    editor's page for the editor's question, the flyout closed (and the
 *    editor still there) for the flyout's.
 *
 * The UI's own limits apply: the editor is edited only while no flyout
 * covers it (a flyout is modal), and a page state is pushed over the
 * editor while its work is unsaved (a tab of a dirty editor) or by
 * opening the flyout. jsdom has no Navigation API: this runs the marks
 * path; the index path is covered by the Chromium journeys.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
  usePathname: () =>
    useSyncExternalStore(
      subscribePageState,
      () => window.location.pathname,
      () => "/",
    ),
  useSearchParams: () =>
    new URLSearchParams(
      useSyncExternalStore(
        subscribePageState,
        () => window.location.search,
        () => "",
      ),
    ),
}));

const EDITOR_Q = "Leave the editor?";
const LAYER_Q = "Leave the flyout?";

/** What the test can reach inside the page. */
const page: {
  flyout: FlyoutParam | null;
  setEditorDirty: (dirty: boolean) => void;
  setLayerDirty: (dirty: boolean) => void;
} = { flyout: null, setEditorDirty: () => {}, setLayerDirty: () => {} };

function Layer({ dirty, close }: { dirty: boolean; close: () => void }) {
  return (
    <>
      {useLeaveGuard(dirty, LAYER_Q, {
        history: true,
        onLeaveInPlace: close,
      })}
    </>
  );
}

function Editor() {
  const [dirty, setDirty] = useState(false);
  const [layerDirty, setLayerDirty] = useState(false);
  const flyout = useFlyoutParam("flyout");
  page.flyout = flyout;
  page.setEditorDirty = setDirty;
  page.setLayerDirty = setLayerDirty;
  const open = flyout.value !== null;
  // A closed flyout keeps nothing typed.
  useEffect(() => {
    if (!open) setLayerDirty(false);
  }, [open]);
  const dialog = useLeaveGuard(dirty, EDITOR_Q, { history: true });
  return (
    <>
      {dialog}
      <output data-testid="editor">{String(dirty)}</output>
      {open ? (
        <LeaveGuardLayer>
          <Layer
            dirty={layerDirty}
            close={() => {
              setLayerDirty(false);
              flyout.close();
            }}
          />
        </LeaveGuardLayer>
      ) : null}
    </>
  );
}

function App() {
  const path = useSyncExternalStore(
    subscribePageState,
    () => window.location.pathname,
    () => "/",
  );
  return path === "/editor" ? <Editor /> : <p>{path}</p>;
}

/** A small seeded generator (mulberry32). */
function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pause = (ms = 20) =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
const where = () => window.location.pathname + window.location.search;
/** Until the location and the dialogs stop moving. */
async function settle() {
  let last = "";
  for (let i = 0; i < 60; i++) {
    await pause(25);
    const now = `${where()}|${questionText() ?? ""}`;
    if (now === last) return;
    last = now;
  }
}
const questionText = () =>
  document.querySelector('[data-slot="modal"]')?.textContent ?? null;
async function answer(text: "Stay" | "Leave") {
  const button = [
    ...document.querySelectorAll<HTMLButtonElement>(
      '[data-slot="modal"] button',
    ),
  ].find((element) => element.textContent === text)!;
  await act(async () => button.click());
}
const onEditor = () => window.location.pathname === "/editor";
const flyoutOpen = () =>
  onEditor() && new URLSearchParams(window.location.search).has("flyout");

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  await releaseHistoryGuard();
});

type Step =
  | "openEditor"
  | "dirtyEditor"
  | "saveEditor"
  | "pushTab"
  | "replace"
  | "openFlyout"
  | "dirtyFlyout"
  | "closeFlyout"
  | "back"
  | "forward"
  | "stay"
  | "leave";

async function run(seed: number, steps: number): Promise<string[]> {
  const next = random(seed);
  const pick = <T,>(items: T[]) => items[Math.floor(next() * items.length)]!;
  // An earlier run's traversals and timers (a Leave's 500 ms check
  // without the Navigation API) have run out.
  await new Promise((resolve) => setTimeout(resolve, 600));
  window.history.replaceState(null, "", "/start");
  window.history.pushState(null, "", "/list");
  ({ unmount } = await mountI18n(<App />));
  /** The unsaved work as the reader made it. */
  const work = { editor: false, layer: false };
  const log: string[] = [];
  let counter = 0;
  for (let i = 0; i < steps; i++) {
    const asked = questionText();
    let options: Step[];
    if (asked !== null) options = ["stay", "leave"];
    else if (window.location.pathname === "/start") options = ["forward"];
    else if (!onEditor()) options = ["openEditor", "back", "forward"];
    else {
      options = ["replace", "back", "forward"];
      if (flyoutOpen()) {
        options.push("dirtyFlyout", "closeFlyout");
        if (work.editor) options.push("pushTab");
      } else {
        options.push("dirtyEditor", "saveEditor", "openFlyout");
        if (work.editor) options.push("pushTab");
      }
    }
    // Back and pushes over a dirty editor are where the guard works
    // hardest: drawn more often.
    const step = pick(
      options.flatMap((option) =>
        option === "back"
          ? [option, option, option]
          : option === "pushTab"
            ? [option, option]
            : [option],
      ),
    );
    log.push(
      `${step} @ ${where()} ${JSON.stringify(window.history.state)} #${window.history.length}${asked ? ` (asked: ${asked})` : ""}`,
    );
    let leftFor: "editor" | "layer" | null = null;
    counter += 1;
    const url = new URL(window.location.href);
    switch (step) {
      case "openEditor":
        await act(async () => pushPageState("/editor"));
        break;
      case "dirtyEditor":
        await act(async () => page.setEditorDirty(true));
        work.editor = true;
        break;
      case "saveEditor":
        await act(async () => page.setEditorDirty(false));
        work.editor = false;
        break;
      case "pushTab":
        url.searchParams.set("tab", String(counter));
        await act(async () => pushPageState(url.pathname + url.search));
        break;
      case "replace":
        url.searchParams.set("q", String(counter));
        await act(async () => replacePageState(url.pathname + url.search));
        break;
      case "openFlyout":
        await act(async () => page.flyout!.open("x"));
        break;
      case "dirtyFlyout":
        await act(async () => page.setLayerDirty(true));
        work.layer = true;
        break;
      case "closeFlyout":
        // Saved or discarded by the reader: the flyout closes clean.
        await act(async () => page.setLayerDirty(false));
        work.layer = false;
        await act(async () => page.flyout!.close());
        break;
      case "back":
        window.history.back();
        break;
      case "forward":
        window.history.forward();
        break;
      case "stay":
        await answer("Stay");
        break;
      case "leave":
        leftFor = asked?.includes(LAYER_Q) ? "layer" : "editor";
        if (leftFor === "layer") work.layer = false;
        else {
          work.editor = false;
          work.layer = false;
        }
        await answer("Leave");
        break;
    }
    await settle();
    await pause(40);
    await settle();
    const state = `${where()} after ${log.join(" → ")}`;
    // 1. Unsaved work is never lost without a question.
    if (work.editor)
      expect(onEditor(), `editor work lost: ${state}`).toBe(true);
    if (work.layer)
      expect(flyoutOpen(), `flyout work lost: ${state}`).toBe(true);
    // 2. After Leave the reader is really off the dirty thing.
    if (leftFor === "editor")
      expect(onEditor(), `still on the editor: ${state}`).toBe(false);
    if (leftFor === "layer") {
      expect(flyoutOpen(), `the flyout is still open: ${state}`).toBe(false);
      expect(onEditor(), `the editor went with the flyout: ${state}`).toBe(
        true,
      );
    }
    // The model and the page agree on what is unsaved.
    if (onEditor() && questionText() === null)
      expect(
        document.querySelector('[data-testid="editor"]')?.textContent,
        `the editor's state: ${state}`,
      ).toBe(String(work.editor));
  }
  return log;
}

describe("the Back guard as a state machine (seeded, bounded)", () => {
  const SEEDS = Array.from({ length: 30 }, (_, i) => 1009 + i * 7919);
  it.each(SEEDS)(
    "seed %i: no unsaved work lost without a question; Leave really leaves",
    async (seed) => {
      await run(seed, 16);
    },
    60_000,
  );
});
