// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  describeHistory,
  model,
  routerPush,
  routerReplace,
  startHistory,
  user,
  type Setup,
} from "./leave-guard-test-history";

/*
 * The Back guard as a state machine: seeded, bounded random sequences
 * over
 * - a page with an editor (its own unsaved work, tabs that are page
 *   states), a flyout that is URL state (useFlyoutParam, a guarded
 *   layer, one form per value) and a sheet inside the flyout (a second
 *   guarded layer),
 * - a page of one form per `?tab=` (each form its own guard, mounted on
 *   only some states of its route),
 * - a wizard whose one guard stands for the step it is on (`entryKey`),
 * - a list and a detail page without guards.
 *
 * Steps: page-state pushes before and after the work is typed, in-place
 * writes, layers opened, dirtied, saved while staying open and closed,
 * a saved flyout moved to another value in place (the page's write or
 * the router's replace), two states pushed above typed work with the
 * router's push first, then Back three times (in every default run), saves followed by the router's push, replace
 * or refresh (Next.js rewriting the entry's state), a reload, the
 * router's own push to the same path (a tab), a leave from code
 * (confirmLeave: the palette, signing out), Back, Forward, Stay and
 * Leave. A third of the runs install a copy of Next.js's history patch
 * (app-router.js) outside the module's wrapper, a third inside it, a
 * third none; half of them have a small Navigation API
 * (leave-guard-test-history.ts). After every step:
 *
 * 1. Unsaved work is never lost without a question.
 * 2. After Leave the reader is really off the dirty thing (the editor's
 *    page; the form's tab; the wizard's step; the flyout or the sheet
 *    closed, what is below still there).
 * 3. No Back press shows nothing: every Back changes the view or asks.
 * 4. Stay changes nothing: the URL, the place in the history, the
 *    unsaved work, and every entry up to the place. The one limit:
 *    entries above the guard's extra entry (reachable only by Forward)
 *    are gone once it asked, so the history ends at the place.
 * 5. No question where Back would lose nothing. One narrow exception:
 *    an editor mounted on a state other than its first (a reload there,
 *    or Back or Forward into it from another page) takes that state as
 *    its home, so it may ask on a state above its first: a question too
 *    many, the safe side.
 * 6. The URL never changes, and the module never moves through the
 *    history, outside the reader's Back, Forward, Leave and their own
 *    navigation: typing, saving, the router's refresh and Stay leave
 *    both alone, and a step's own write lands exactly where it wrote.
 *
 * What it cannot produce: entries of another document (jsdom has one;
 * e2e/back-guard-shallow.spec.ts walks them in a browser), a click on a
 * link while dirty (the click guard; leave-guard.test.tsx), a page
 * guard's onLeaveInPlace, hash entries, and Next's own handling of
 * popstate.
 *
 * Every run starts with a fresh module (vi.resetModules), as a new
 * document would.
 *
 * LEAVE_GUARD_MODEL_SEEDS (default 8) and LEAVE_GUARD_MODEL_STEPS
 * (default 18) set how many runs and how long; a nightly run can take
 * LEAVE_GUARD_MODEL_SEEDS=500 LEAVE_GUARD_MODEL_STEPS=40.
 * LEAVE_GUARD_MODEL_SEED=<n> runs the one seed a failure names, and
 * LEAVE_GUARD_MODEL_TRACE=1 prints the history's entries with their
 * marks after every step.
 */

const SEEDS = Number(process.env.LEAVE_GUARD_MODEL_SEEDS ?? 8);
const STEPS = Number(process.env.LEAVE_GUARD_MODEL_STEPS ?? 18);

const EDITOR_Q = "Leave the editor?";
const FORM_Q = "Leave the form?";
const FLYOUT_Q = "Leave the flyout?";
const SHEET_Q = "Leave the sheet?";
const WIZARD_Q = "Leave the step?";

vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  // The router follows the history: traversals, its own writes and the
  // page's shallow ones (the guard module of the current run tells).
  const subscribe = (changed: () => void) => {
    window.addEventListener("popstate", changed);
    window.addEventListener("model-navigation", changed);
    const off = (
      globalThis as { modelSubscribe?: (changed: () => void) => () => void }
    ).modelSubscribe?.(changed);
    return () => {
      window.removeEventListener("popstate", changed);
      window.removeEventListener("model-navigation", changed);
      off?.();
    };
  };
  return {
    useRouter: () => ({ push() {}, replace() {}, refresh() {} }),
    usePathname: () =>
      useSyncExternalStore(
        subscribe,
        () => window.location.pathname,
        () => "/",
      ),
    useSearchParams: () =>
      new URLSearchParams(
        useSyncExternalStore(
          subscribe,
          () => window.location.search,
          () => "",
        ),
      ),
  };
});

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

type Kit = Awaited<ReturnType<typeof loadKit>>;
/** A fresh module graph: the guard as a new document has it. */
async function loadKit() {
  vi.resetModules();
  const React = await import("react");
  const guard = await import("./leave-guard");
  (
    globalThis as { modelSubscribe?: (changed: () => void) => () => void }
  ).modelSubscribe = guard.subscribePageState;
  const { useFlyoutParam } = await import("@/components/page/use-flyout-param");
  const { confirmLeave } = await import("@/lib/leave-check");
  const { mountI18n } = await import("@/lib/i18n/test-render");
  const page = {
    flyout: null as null | { open(v: string): void; close(): void },
    setEditor: (_: boolean) => {},
    setFlyout: (_: boolean) => {},
    setSheet: (_: boolean) => {},
    setSheetOpen: (_: boolean) => {},
    setForm: (_: boolean) => {},
    setWizard: (_: boolean) => {},
    /** The editor's URL signature where it last mounted. */
    editorMountedAt: "|",
  };
  const { useState, useEffect, createElement: h, Fragment } = React;
  function Guard(props: {
    dirty: boolean;
    question: string;
    close?: () => void;
  }) {
    return h(
      Fragment,
      null,
      guard.useLeaveGuard(props.dirty, props.question, {
        history: true,
        ...(props.close ? { onLeaveInPlace: props.close } : {}),
      }),
    );
  }
  function Sheet({ close }: { close: () => void }) {
    const [dirty, setDirty] = useState(false);
    page.setSheet = setDirty;
    return h(
      "div",
      { "data-testid": "sheet", "data-dirty": String(dirty) },
      h(Guard, { dirty, question: SHEET_Q, close }),
    );
  }
  function Flyout({ close }: { close: () => void }) {
    const [dirty, setDirty] = useState(false);
    const [sheet, setSheet] = useState(false);
    page.setFlyout = setDirty;
    page.setSheetOpen = setSheet;
    return h(
      "div",
      { "data-testid": "flyout", "data-dirty": String(dirty) },
      h(Guard, { dirty, question: FLYOUT_Q, close }),
      sheet
        ? h(
            guard.LeaveGuardLayer,
            null,
            h(Sheet, { close: () => setSheet(false) }),
          )
        : null,
    );
  }
  function Editor() {
    useState(() => {
      const params = new URLSearchParams(window.location.search);
      page.editorMountedAt = `${params.get("tab") ?? ""}|${params.get("flyout") ?? ""}`;
      return null;
    });
    const [dirty, setDirty] = useState(false);
    const flyout = useFlyoutParam("flyout");
    page.flyout = flyout;
    page.setEditor = setDirty;
    return h(
      "div",
      { "data-testid": "editor", "data-dirty": String(dirty) },
      h(Guard, { dirty, question: EDITOR_Q }),
      flyout.value !== null
        ? h(
            guard.LeaveGuardLayer,
            null,
            // Keyed by what it shows: another value is another form.
            h(Flyout, { key: flyout.value, close: () => flyout.close() }),
          )
        : null,
    );
  }
  function Form({ tab }: { tab: string }) {
    const [dirty, setDirty] = useState(false);
    page.setForm = setDirty;
    return h(
      "div",
      { "data-testid": "form", "data-tab": tab, "data-dirty": String(dirty) },
      h(Guard, { dirty, question: FORM_Q }),
    );
  }
  /** One form per `?tab=`, each with its own guard (Task 25's shape). */
  function Install() {
    const [search, setSearch] = useState(window.location.search);
    useEffect(() => {
      const moved = () => setSearch(window.location.search);
      window.addEventListener("popstate", moved);
      window.addEventListener("model-navigation", moved);
      const off = guard.subscribePageState(moved);
      return () => {
        window.removeEventListener("popstate", moved);
        window.removeEventListener("model-navigation", moved);
        off();
      };
    }, []);
    const tab = new URLSearchParams(search).get("tab") ?? "a";
    return h(Form, { key: tab, tab });
  }
  /**
   * A wizard: one guard for the page, standing for the step the page
   * is on (`entryKey`), its steps pushed as page states.
   */
  function Wizard() {
    const [dirty, setDirty] = useState(false);
    page.setWizard = setDirty;
    const [search, setSearch] = useState(window.location.search);
    useEffect(() => {
      const moved = () => setSearch(window.location.search);
      window.addEventListener("popstate", moved);
      window.addEventListener("model-navigation", moved);
      const off = guard.subscribePageState(moved);
      return () => {
        window.removeEventListener("popstate", moved);
        window.removeEventListener("model-navigation", moved);
        off();
      };
    }, []);
    const step = new URLSearchParams(search).get("step") ?? "1";
    return h(
      "div",
      { "data-testid": "wizard", "data-dirty": String(dirty) },
      guard.useLeaveGuard(dirty, WIZARD_Q, { history: true, entryKey: step }),
    );
  }
  function App() {
    const [path, setPath] = useState(window.location.pathname);
    useEffect(() => {
      const moved = () => setPath(window.location.pathname);
      window.addEventListener("popstate", moved);
      window.addEventListener("model-navigation", moved);
      const off = guard.subscribePageState(moved);
      return () => {
        window.removeEventListener("popstate", moved);
        window.removeEventListener("model-navigation", moved);
        off();
      };
    }, []);
    return path === "/editor"
      ? h(Editor)
      : path === "/inst"
        ? h(Install)
        : path === "/wiz"
          ? h(Wizard)
          : h("p", null, path);
  }
  const { act } = React;
  const { unmount } = await mountI18n(h(App));
  return { act, guard, page, unmount, confirmLeave };
}

const pause = (kit: Kit, ms = 15) =>
  kit.act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
const url = () => window.location.pathname + window.location.search;
const question = () =>
  document.querySelector('[data-slot="modal"]')?.textContent ?? null;
const testid = (id: string) =>
  document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const view = () =>
  `${url()}|${testid("flyout") ? "F" : ""}${testid("sheet") ? "S" : ""}`;
async function settle(kit: Kit) {
  let last = "";
  for (let i = 0; i < 80; i++) {
    await pause(kit);
    const now = `${view()}|${question() ?? ""}|${window.history.length}`;
    if (now === last) return;
    last = now;
  }
}
async function answer(kit: Kit, text: "Stay" | "Leave") {
  const button = [
    ...document.querySelectorAll<HTMLButtonElement>(
      '[data-slot="modal"] button',
    ),
  ].find((element) => element.textContent === text)!;
  await kit.act(async () => button.click());
}
let kit: Kit | null = null;
afterEach(async () => {
  await kit?.unmount();
  kit = null;
  document.body.innerHTML = "";
});

type Step =
  | "openEditor"
  | "dirtyEditor"
  | "saveEditor"
  | "pushTab"
  | "routerTab"
  | "openInst"
  | "openWizard"
  | "dirtyWizard"
  | "saveWizard"
  | "nextStep"
  | "moveFlyout"
  | "twoPushes"
  | "leaveByCode"
  | "dirtyForm"
  | "saveForm"
  | "replace"
  | "openFlyout"
  | "dirtyFlyout"
  | "saveFlyout"
  | "closeFlyout"
  | "openSheet"
  | "dirtySheet"
  | "closeSheet"
  | "saveThenPush"
  | "saveThenReplace"
  | "saveThenRefresh"
  | "refresh"
  | "reload"
  | "back"
  | "forward"
  | "stay"
  | "leave";

async function run(seed: number, steps: number) {
  const next = random(seed);
  // Next's history patch: none, outside the module's wrapper (the module
  // loaded first, the router patched after), or inside it.
  const setup: Setup = {
    name: "",
    order: (["none", "next-outside", "module-outside"] as const)[seed % 3]!,
    navigation: seed % 2 === 0,
  };
  kit = await startHistory(setup, ["/start", "/list"], loadKit);
  const work = {
    editor: false,
    flyout: false,
    sheet: false,
    form: null as string | null,
    wizard: false,
  };
  const signature = () => {
    const params = new URLSearchParams(window.location.search);
    return `${params.get("tab") ?? ""}|${params.get("flyout") ?? ""}`;
  };
  const log: string[] = [];
  let counter = 0;
  /** Before the Back that asked: what Stay must bring back. */
  let beforeBack: {
    url: string;
    length: number;
    index: number;
    work: string;
    entries: number;
  } | null = null;
  /** Back presses still to make after two pushes above the work. */
  let walkBack = 0;
  /** From which step on the run makes those two pushes, once. */
  const walkAt = 2 + Math.floor(next() * 4);
  let walked = false;
  /** A leave from code (confirmLeave) waiting for its answer. */
  let byCode: Promise<boolean> | null = null;
  for (let i = 0; i < steps; i++) {
    const asked = question();
    const onEditor = window.location.pathname === "/editor";
    const flyout = !!testid("flyout");
    const sheet = !!testid("sheet");
    const dirty =
      work.editor ||
      work.flyout ||
      work.sheet ||
      work.form !== null ||
      work.wizard;
    const onInst = window.location.pathname === "/inst";
    const onWizard = window.location.pathname === "/wiz";
    let options: Step[];
    if (asked !== null) options = ["stay", "leave"];
    else if (window.location.pathname === "/start") options = ["forward"];
    else if (onInst) {
      options = ["replace", "back", "back", "forward", "refresh"];
      // A tab link with typed work asks at the click (the link guard),
      // not at Back: the model switches tabs only while the form is clean.
      options.push(work.form ? "saveForm" : "dirtyForm");
      if (!work.form) options.push("routerTab");
      if (!dirty) options.push("reload");
      if (dirty) options.push("saveThenPush", "saveThenRefresh");
    } else if (onWizard) {
      options = ["replace", "back", "back", "forward", "refresh", "nextStep"];
      options.push(work.wizard ? "saveWizard" : "dirtyWizard");
      options.push(dirty ? "saveThenPush" : "reload", "leaveByCode");
    } else if (!onEditor)
      options = [
        "openEditor",
        "openInst",
        "openWizard",
        "back",
        "forward",
        "refresh",
      ];
    else {
      options = ["replace", "back", "back", "forward", "refresh"];
      if (!dirty) options.push("reload");
      if (sheet) options.push("dirtySheet", "closeSheet");
      else if (flyout)
        options.push(
          "dirtyFlyout",
          "saveFlyout",
          "closeFlyout",
          "openSheet",
          "moveFlyout",
        );
      else
        options.push(
          "dirtyEditor",
          "saveEditor",
          "pushTab",
          "routerTab",
          "openFlyout",
          "leaveByCode",
        );
      // Typed work, then two states pushed above its entry, the first
      // by the router (a tab set through the router, then another tab or
      // a flyout), then Back three times (C-X1). Every run also makes it
      // once on purpose (`walkAt`), so the default run walks it.
      if (work.editor && !flyout) options.push("twoPushes");
      if (dirty && !sheet)
        options.push("saveThenPush", "saveThenReplace", "saveThenRefresh");
    }
    let step = options[Math.floor(next() * options.length)]!;
    if (walkBack > 0 && asked === null) {
      step = "back";
      walkBack -= 1;
    } else if (i >= walkAt && !walked && asked === null) {
      // Once in every run, as soon as the page allows: to the editor,
      // work typed, two pushes above it, Back three times.
      if (onEditor && !flyout) step = work.editor ? "twoPushes" : "dirtyEditor";
      else if (!onEditor && !dirty && window.location.pathname !== "/start")
        step = "openEditor";
    }
    if (step === "twoPushes") walked = true;
    log.push(`${step} @ ${url()}${asked ? " (asked)" : ""}`);
    counter += 1;
    let leftFor: "editor" | "flyout" | "sheet" | "form" | "wizard" | null =
      null;
    let stepLeft: string | null = null;
    const formLeft = work.form;
    const here = new URL(window.location.href);
    const before = {
      url: url(),
      length: window.history.length,
      index: model.index,
      work: JSON.stringify(work),
      view: view(),
      entries: model.urls.length,
    };
    model.codeMoves = 0;
    model.pops = 0;
    /** Where the step itself sends the page; null: Back, Forward, Leave. */
    let expected: string | null = before.url;
    const { act, page } = kit;
    switch (step) {
      case "openEditor":
        await act(async () => routerPush("/editor"));
        expected = "/editor";
        break;
      case "openWizard":
        await act(async () => routerPush("/wiz"));
        expected = "/wiz";
        break;
      case "dirtyWizard":
        await act(async () => page.setWizard(true));
        work.wizard = true;
        break;
      case "saveWizard":
        await act(async () => page.setWizard(false));
        work.wizard = false;
        break;
      case "nextStep":
        here.searchParams.set("step", String(counter));
        expected = here.pathname + here.search;
        await act(async () => kit!.guard.pushPageState(expected!));
        break;
      case "moveFlyout":
        // Saved, and the flyout moves to what it made: its parameter
        // changes in place, by the page's write or by the router's.
        await act(async () => page.setFlyout(false));
        work.flyout = false;
        here.searchParams.set("flyout", String(counter));
        expected = here.pathname + here.search;
        await act(async () =>
          counter % 2 === 0
            ? routerReplace(expected!)
            : kit!.guard.replacePageState(expected!),
        );
        break;
      case "twoPushes":
        here.searchParams.set("tab", String(counter));
        await act(async () => routerPush(here.pathname + here.search));
        if (counter % 2 === 0) {
          here.searchParams.set("tab", `${counter}b`);
          expected = here.pathname + here.search;
          await act(async () => routerPush(expected!));
        } else {
          here.searchParams.set("flyout", "x");
          expected = here.pathname + here.search;
          await act(async () => page.flyout!.open("x"));
        }
        walkBack = 3;
        break;
      case "leaveByCode":
        // The command palette, signing out: confirmLeave, then the push.
        beforeBack = null;
        await act(async () => {
          byCode = kit!.confirmLeave();
        });
        await settle(kit);
        if (question() === null) {
          expect(
            dirty,
            `left by code without a question: ${log.join(" → ")}`,
          ).toBe(false);
          expect(await byCode).toBe(true);
          byCode = null;
          await act(async () => routerPush("/detail"));
          expected = "/detail";
        }
        break;
      case "dirtyEditor":
        await act(async () => page.setEditor(true));
        work.editor = true;
        break;
      case "saveEditor":
        await act(async () => page.setEditor(false));
        work.editor = false;
        break;
      case "openInst":
        await act(async () => routerPush("/inst"));
        expected = "/inst";
        break;
      case "routerTab":
        // The router's own push to the same path (a RouteTabs link).
        here.searchParams.set("tab", String(counter));
        expected = here.pathname + here.search;
        await act(async () => routerPush(expected!));
        break;
      case "dirtyForm":
        await act(async () => page.setForm(true));
        work.form = testid("form")?.dataset.tab ?? null;
        break;
      case "saveForm":
        await act(async () => page.setForm(false));
        work.form = null;
        break;
      case "pushTab":
        here.searchParams.set("tab", String(counter));
        expected = here.pathname + here.search;
        await act(async () => kit!.guard.pushPageState(expected!));
        break;
      case "replace":
        here.searchParams.set("q", String(counter));
        expected = here.pathname + here.search;
        await act(async () => kit!.guard.replacePageState(expected!));
        break;
      case "openFlyout":
        here.searchParams.set("flyout", "x");
        expected = here.pathname + here.search;
        await act(async () => page.flyout!.open("x"));
        break;
      case "dirtyFlyout":
        await act(async () => page.setFlyout(true));
        work.flyout = true;
        break;
      case "saveFlyout":
        await act(async () => page.setFlyout(false));
        work.flyout = false;
        break;
      case "closeFlyout":
        await act(async () => page.setFlyout(false));
        work.flyout = false;
        await act(async () => page.flyout!.close());
        // The reader's own close: Back, or the parameter written away.
        expected = null;
        break;
      case "openSheet":
        await act(async () => page.setSheetOpen(true));
        break;
      case "dirtySheet":
        await act(async () => page.setSheet(true));
        work.sheet = true;
        break;
      case "closeSheet":
        await act(async () => page.setSheet(false));
        work.sheet = false;
        await act(async () => page.setSheetOpen(false));
        break;
      case "saveThenPush":
      case "saveThenReplace":
      case "saveThenRefresh":
        await act(async () => {
          if (onInst) page.setForm(false);
          else if (onWizard) page.setWizard(false);
          else {
            page.setEditor(false);
            if (flyout) page.setFlyout(false);
          }
        });
        work.editor = false;
        work.flyout = false;
        work.form = null;
        work.wizard = false;
        if (step === "saveThenPush") {
          expected = "/detail";
          await act(async () => routerPush("/detail"));
        } else if (step === "saveThenReplace") {
          here.searchParams.set("saved", String(counter));
          expected = here.pathname + here.search;
          await act(async () => routerReplace(expected!));
        } else await act(async () => routerReplace());
        break;
      case "refresh":
        await act(async () => routerReplace());
        break;
      case "reload":
        await kit.unmount();
        kit = await loadKit();
        break;
      case "back":
        beforeBack = before;
        expected = null;
        user.back();
        break;
      case "forward":
        expected = null;
        user.forward();
        break;
      case "stay":
        await answer(kit, "Stay");
        if (byCode) {
          expect(await byCode).toBe(false);
          byCode = null;
        }
        break;
      case "leave":
        expected = null;
        if (byCode) {
          // Left from code: every guard is told, then the page goes.
          work.editor = work.flyout = work.sheet = work.wizard = false;
          work.form = null;
          await answer(kit, "Leave");
          expect(await byCode).toBe(true);
          byCode = null;
          await act(async () => routerPush("/detail"));
          await settle(kit);
          expect(url(), `left by code: ${log.join(" → ")}`).toBe("/detail");
          break;
        }
        stepLeft = new URLSearchParams(window.location.search).get("step");
        leftFor = asked!.includes(SHEET_Q)
          ? "sheet"
          : asked!.includes(FLYOUT_Q)
            ? "flyout"
            : asked!.includes(FORM_Q)
              ? "form"
              : asked!.includes(WIZARD_Q)
                ? "wizard"
                : "editor";
        if (leftFor === "form") work.form = null;
        // The wizard keeps what it holds; only the step is left.
        else if (leftFor === "wizard") void 0;
        else if (leftFor === "sheet") work.sheet = false;
        else if (leftFor === "flyout") {
          work.flyout = false;
          work.sheet = false;
        } else {
          work.editor = false;
          work.flyout = false;
          work.sheet = false;
        }
        await answer(kit, "Leave");
        break;
    }
    await settle(kit);
    const state = `seed ${seed}: ${view()} after ${log.join(" → ")}\n${describeHistory()}`;
    if (process.env.LEAVE_GUARD_MODEL_TRACE)
      console.log(`${log.at(-1)}\n${describeHistory()}`);
    const nowAsked = question();
    const onEditorNow = window.location.pathname === "/editor";
    // Leave from the wizard's first step leaves the wizard, with the
    // reader's consent; from a later step only that step is left.
    if (leftFor === "wizard" && window.location.pathname !== "/wiz")
      work.wizard = false;
    // 1. Unsaved work is never lost without a question.
    if (work.editor)
      expect(onEditorNow, `editor work lost: ${state}`).toBe(true);
    if (work.flyout)
      expect(!!testid("flyout"), `flyout work lost: ${state}`).toBe(true);
    if (work.sheet)
      expect(!!testid("sheet"), `sheet work lost: ${state}`).toBe(true);
    if (work.form !== null)
      expect(testid("form")?.dataset.tab, `form work lost: ${state}`).toBe(
        work.form,
      );
    if (work.wizard)
      expect(!!testid("wizard"), `wizard work lost: ${state}`).toBe(true);
    // 2. After Leave the reader is really off the dirty thing.
    if (leftFor === "editor")
      expect(onEditorNow, `still on the editor: ${state}`).toBe(false);
    if (leftFor === "flyout") {
      expect(!!testid("flyout"), `the flyout stays: ${state}`).toBe(false);
      expect(onEditorNow, `the editor went too: ${state}`).toBe(true);
    }
    if (leftFor === "form")
      expect(testid("form")?.dataset.tab, `the form stays: ${state}`).not.toBe(
        formLeft,
      );
    if (leftFor === "wizard")
      expect(
        testid("wizard")
          ? new URLSearchParams(window.location.search).get("step")
          : "gone",
        `still on the step: ${state}`,
      ).not.toBe(stepLeft);
    if (leftFor === "sheet") {
      expect(!!testid("sheet"), `the sheet stays: ${state}`).toBe(false);
      expect(!!testid("flyout"), `the flyout went too: ${state}`).toBe(true);
    }
    // 3. No Back press shows nothing.
    if (step === "back" && nowAsked === null)
      expect(view(), `a Back that showed nothing: ${state}`).not.toBe(
        before.view,
      );
    // 4. Stay changes nothing: the URL, the place, the work, and every
    // entry up to the place. The one limit: entries above the guard's
    // extra entry (reachable only by Forward) are gone once it asked.
    if (step === "stay" && beforeBack) {
      expect(url(), `Stay moved the URL: ${state}`).toBe(beforeBack.url);
      expect(model.index, `Stay moved the place: ${state}`).toBe(
        beforeBack.index,
      );
      const above = beforeBack.entries - (beforeBack.index + 1);
      expect(window.history.length, `Stay changed the history: ${state}`).toBe(
        beforeBack.length - above,
      );
      expect(JSON.stringify(work), `Stay changed the work: ${state}`).toBe(
        beforeBack.work,
      );
    }
    // 5. No question where Back would lose nothing.
    if (step === "back" && nowAsked !== null) {
      if (nowAsked.includes(SHEET_Q))
        expect(work.sheet, `a question too many: ${state}`).toBe(true);
      else if (nowAsked.includes(FLYOUT_Q))
        expect(work.flyout, `a question too many: ${state}`).toBe(true);
      else if (nowAsked.includes(FORM_Q))
        expect(work.form, `a question too many: ${state}`).not.toBeNull();
      else if (nowAsked.includes(WIZARD_Q))
        expect(work.wizard, `a question too many: ${state}`).toBe(true);
      else {
        expect(work.editor, `a question too many: ${state}`).toBe(true);
        // Only on the editor's first state (its page entered from the
        // list): every other state of it is one Back loses nothing at.
        // The exception: an editor mounted on a later state (a reload
        // there, Back or Forward into it from another page) takes that
        // state as its home.
        if (kit.page.editorMountedAt === "|")
          expect(signature(), `asked above the editor's home: ${state}`).toBe(
            "|",
          );
      }
    }
    // 6. The URL never changes, and the module never moves through the
    // history, outside the reader's Back, Forward, Leave and their own
    // navigation: typing, saving, opening a sheet, the router's refresh
    // and Stay leave both alone; a step's own write lands where it wrote.
    if (expected !== null) {
      expect(url(), `the URL changed unasked: ${state}`).toBe(expected);
      expect(
        model.codeMoves,
        `the module moved through the history: ${state}`,
      ).toBe(0);
      expect(model.pops, `a traversal nobody asked for: ${state}`).toBe(0);
    }
    // The page and the model agree on what is unsaved (a part that
    // mounted again lost its work).
    if (nowAsked === null && onEditorNow) {
      expect(testid("editor")?.dataset.dirty, `editor state: ${state}`).toBe(
        String(work.editor),
      );
      if (testid("flyout"))
        expect(testid("flyout")?.dataset.dirty, `flyout state: ${state}`).toBe(
          String(work.flyout),
        );
      if (testid("sheet"))
        expect(testid("sheet")?.dataset.dirty, `sheet state: ${state}`).toBe(
          String(work.sheet),
        );
    }
  }
}

describe("the Back guard as a state machine (seeded, bounded)", () => {
  // LEAVE_GUARD_MODEL_SEED=<n> runs that one seed (a failure's).
  const seeds = process.env.LEAVE_GUARD_MODEL_SEED
    ? [Number(process.env.LEAVE_GUARD_MODEL_SEED)]
    : Array.from({ length: SEEDS }, (_, i) => 1009 + i * 7919);
  it.each(seeds)(
    "seed %i: no work lost unasked, Leave leaves, no dead Back, Stay keeps, no question too many, the URL stays put",
    async (seed) => {
      await run(seed, STEPS);
    },
    120_000,
  );
});
