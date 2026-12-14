// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

/*
 * The Back guard as a state machine: seeded, bounded random sequences
 * over a page with an editor (its own unsaved work, tabs that are page
 * states), a flyout that is URL state (useFlyoutParam, a guarded layer)
 * and a sheet inside the flyout (a second guarded layer), plus a list
 * a page of one form per `?tab=` (each form its own guard, mounted on
 * only some states of its route: Task 25's shape), and a list and a
 * detail page without guards. Steps: page-state pushes before and
 * after the editor is dirty, in-place writes, layers opened, dirtied,
 * saved while staying open and closed, saves followed by the router's
 * push, replace or refresh (Next.js rewriting the entry's state), a
 * reload, the router's own push to the same path (a tab), Back,
 * Forward, Stay and Leave. A third of the runs install a copy of
 * Next.js's history patch (app-router.js) outside the module's wrapper,
 * a third inside it, a third none. After every step:
 *
 * 1. Unsaved work is never lost without a question.
 * 2. After Leave the reader is really off the dirty thing (the editor's
 *    page; the flyout or the sheet closed, what is below still there).
 * 3. No Back press shows nothing: every Back changes the URL or asks.
 * 4. Stay changes nothing: URL, history length, place, unsaved work.
 * 5. No question where Back would lose nothing. One narrow exception:
 *    an editor mounted on a state other than its first (a reload there,
 *    or Back or Forward into it from another page) takes that state as
 *    its home, so it may ask on a state above its first: a question too
 *    many, the safe side.
 *
 * Every run starts with a fresh module (vi.resetModules), as a new
 * document would. Half of the runs give the page a small Navigation API
 * (`window.navigation`: the entry's index and the entries' URLs, driven
 * by the history itself), so both of the guard's paths run.
 *
 * LEAVE_GUARD_MODEL_SEEDS (default 8) and LEAVE_GUARD_MODEL_STEPS
 * (default 18) set how many runs and how long; a nightly run can take
 * LEAVE_GUARD_MODEL_SEEDS=500 LEAVE_GUARD_MODEL_STEPS=40.
 * LEAVE_GUARD_MODEL_SEED=<n> runs the one seed a failure names.
 */

const SEEDS = Number(process.env.LEAVE_GUARD_MODEL_SEEDS ?? 8);
const STEPS = Number(process.env.LEAVE_GUARD_MODEL_STEPS ?? 18);

const EDITOR_Q = "Leave the editor?";
const FORM_Q = "Leave the form?";
const FLYOUT_Q = "Leave the flyout?";
const SHEET_Q = "Leave the sheet?";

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

/*
 * The history as the test sees it: every entry carries its index
 * (`__i`), so the place after a traversal is known, and a fake
 * Navigation API can answer from it.
 */
const model = { index: 0, urls: [] as string[], fake: false };
const rawPush = window.history.pushState.bind(window.history);
const rawReplace = window.history.replaceState.bind(window.history);
window.history.pushState = function (data, unused, url) {
  model.index += 1;
  rawPush({ ...((data as object) ?? {}), __i: model.index }, unused, url);
  model.urls.length = model.index;
  model.urls.push(window.location.href);
};
window.history.replaceState = function (data, unused, url) {
  rawReplace({ ...((data as object) ?? {}), __i: model.index }, unused, url);
  model.urls[model.index] = window.location.href;
};
const testPush = window.history.pushState;
const testReplace = window.history.replaceState;
/** Back to the test's own layer only: no module wrapper, no router. */
function resetHistoryLayers() {
  window.history.pushState = testPush;
  window.history.replaceState = testReplace;
  delete (window.history as unknown as Record<symbol, unknown>)[
    Symbol.for("netrics.leaveGuard.history")
  ];
}
/**
 * A copy of Next.js 16's history patch (app-router.js, its useEffect):
 * a write without the router's state gets the router's state copied in;
 * the router's own writes (`__NA`) pass as they are.
 */
function installNextPatch() {
  const push = window.history.pushState.bind(window.history);
  const replace = window.history.replaceState.bind(window.history);
  const copy = (data: unknown) => {
    const next = { ...((data as object) ?? {}) } as Record<string, unknown>;
    const now = window.history.state as Record<string, unknown> | null;
    if (now?.__PRIVATE_NEXTJS_INTERNALS_TREE)
      next.__PRIVATE_NEXTJS_INTERNALS_TREE =
        now.__PRIVATE_NEXTJS_INTERNALS_TREE;
    if (now?.__NA) next.__NA = now.__NA;
    return next;
  };
  window.history.pushState = function (data, unused, url) {
    const own = data as Record<string, unknown> | null;
    if (own?.__NA || own?._N) return push(data, unused, url);
    return push(copy(data), unused, url);
  };
  window.history.replaceState = function (data, unused, url) {
    const own = data as Record<string, unknown> | null;
    if (own?.__NA || own?._N) return replace(data, unused, url);
    return replace(copy(data), unused, url);
  };
}
// First, so the index is known before any other listener runs.
window.addEventListener("popstate", () => {
  const index = (window.history.state as { __i?: number } | null)?.__i;
  if (typeof index === "number") model.index = index;
});
const fakeNavigation = {
  get currentEntry() {
    return { index: model.index };
  },
  entries: () => model.urls.map((url) => ({ sameDocument: true, url })),
  addEventListener() {},
  removeEventListener() {},
};
function useFakeNavigation(on: boolean) {
  model.fake = on;
  Object.defineProperty(window, "navigation", {
    configurable: true,
    get: () => (model.fake ? fakeNavigation : undefined),
  });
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
  const { mountI18n } = await import("@/lib/i18n/test-render");
  const page = {
    flyout: null as null | { open(v: string): void; close(): void },
    setEditor: (_: boolean) => {},
    setFlyout: (_: boolean) => {},
    setSheet: (_: boolean) => {},
    setSheetOpen: (_: boolean) => {},
    setForm: (_: boolean) => {},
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
            h(Flyout, { close: () => flyout.close() }),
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
        : h("p", null, path);
  }
  const { act } = React;
  const { unmount } = await mountI18n(h(App));
  return { act, guard, page, unmount };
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
/** The router's write to the current entry, as Next.js makes it. */
const routerReplace = (href = window.location.href) => {
  window.history.replaceState({ __NA: true }, "", href);
  window.dispatchEvent(new Event("model-navigation"));
};
const routerPush = (href: string) => {
  window.history.pushState({ __NA: true }, "", href);
  window.dispatchEvent(new Event("model-navigation"));
};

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
  useFakeNavigation(seed % 2 === 0);
  // Next's history patch: none, outside the module's wrapper (the module
  // loaded first, the router patched after), or inside it.
  const order = (["none", "next-outside", "module-outside"] as const)[
    seed % 3
  ]!;
  resetHistoryLayers();
  const router = { __NA: true, __PRIVATE_NEXTJS_INTERNALS_TREE: "tree" };
  window.history.replaceState(router, "", "/start");
  window.history.pushState(router, "", "/list");
  if (order === "module-outside") installNextPatch();
  kit = await loadKit();
  if (order === "next-outside") installNextPatch();
  const work = {
    editor: false,
    flyout: false,
    sheet: false,
    form: null as string | null,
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
  } | null = null;
  for (let i = 0; i < steps; i++) {
    const asked = question();
    const onEditor = window.location.pathname === "/editor";
    const flyout = !!testid("flyout");
    const sheet = !!testid("sheet");
    const dirty =
      work.editor || work.flyout || work.sheet || work.form !== null;
    const onInst = window.location.pathname === "/inst";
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
    } else if (!onEditor)
      options = ["openEditor", "openInst", "back", "forward", "refresh"];
    else {
      options = ["replace", "back", "back", "forward", "refresh"];
      if (!dirty) options.push("reload");
      if (sheet) options.push("dirtySheet", "closeSheet");
      else if (flyout)
        options.push("dirtyFlyout", "saveFlyout", "closeFlyout", "openSheet");
      else
        options.push(
          "dirtyEditor",
          "saveEditor",
          "pushTab",
          "routerTab",
          "openFlyout",
        );
      if (dirty && !sheet)
        options.push("saveThenPush", "saveThenReplace", "saveThenRefresh");
    }
    const step = options[Math.floor(next() * options.length)]!;
    log.push(`${step} @ ${url()}${asked ? " (asked)" : ""}`);
    counter += 1;
    let leftFor: "editor" | "flyout" | "sheet" | "form" | null = null;
    const formLeft = work.form;
    const here = new URL(window.location.href);
    const before = {
      url: url(),
      length: window.history.length,
      index: model.index,
      work: JSON.stringify(work),
      view: view(),
    };
    const { act, page } = kit;
    switch (step) {
      case "openEditor":
        await act(async () => routerPush("/editor"));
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
        break;
      case "routerTab":
        // The router's own push to the same path (a RouteTabs link).
        here.searchParams.set("tab", String(counter));
        await act(async () => routerPush(here.pathname + here.search));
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
        await act(async () =>
          kit!.guard.pushPageState(here.pathname + here.search),
        );
        break;
      case "replace":
        here.searchParams.set("q", String(counter));
        await act(async () =>
          kit!.guard.replacePageState(here.pathname + here.search),
        );
        break;
      case "openFlyout":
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
          else {
            page.setEditor(false);
            if (flyout) page.setFlyout(false);
          }
        });
        work.editor = false;
        work.flyout = false;
        work.form = null;
        if (step === "saveThenPush")
          await act(async () => routerPush("/detail"));
        else if (step === "saveThenReplace") {
          here.searchParams.set("saved", String(counter));
          await act(async () => routerReplace(here.pathname + here.search));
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
        window.history.back();
        break;
      case "forward":
        window.history.forward();
        break;
      case "stay":
        await answer(kit, "Stay");
        break;
      case "leave":
        leftFor = asked!.includes(SHEET_Q)
          ? "sheet"
          : asked!.includes(FLYOUT_Q)
            ? "flyout"
            : asked!.includes(FORM_Q)
              ? "form"
              : "editor";
        if (leftFor === "form") work.form = null;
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
    const state = `seed ${seed}: ${view()} after ${log.join(" → ")}`;
    const nowAsked = question();
    const onEditorNow = window.location.pathname === "/editor";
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
    if (leftFor === "sheet") {
      expect(!!testid("sheet"), `the sheet stays: ${state}`).toBe(false);
      expect(!!testid("flyout"), `the flyout went too: ${state}`).toBe(true);
    }
    // 3. No Back press shows nothing.
    if (step === "back" && nowAsked === null)
      expect(view(), `a Back that showed nothing: ${state}`).not.toBe(
        before.view,
      );
    // 4. Stay changes nothing.
    if (step === "stay" && beforeBack) {
      expect(url(), `Stay moved the URL: ${state}`).toBe(beforeBack.url);
      expect(window.history.length, `Stay changed the history: ${state}`).toBe(
        beforeBack.length,
      );
      if (model.fake)
        expect(model.index, `Stay moved the place: ${state}`).toBe(
          beforeBack.index,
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
    // The page and the model agree on what is unsaved.
    if (nowAsked === null && onEditorNow)
      expect(testid("editor")?.dataset.dirty, `editor state: ${state}`).toBe(
        String(work.editor),
      );
  }
}

describe("the Back guard as a state machine (seeded, bounded)", () => {
  // LEAVE_GUARD_MODEL_SEED=<n> runs that one seed (a failure's).
  const seeds = process.env.LEAVE_GUARD_MODEL_SEED
    ? [Number(process.env.LEAVE_GUARD_MODEL_SEED)]
    : Array.from({ length: SEEDS }, (_, i) => 1009 + i * 7919);
  it.each(seeds)(
    "seed %i: no work lost unasked, Leave leaves, no dead Back, Stay keeps, no question too many",
    async (seed) => {
      await run(seed, STEPS);
    },
    120_000,
  );
});
