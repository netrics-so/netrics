/*
 * For the Back guard's tests in jsdom (the state-machine test and the
 * hand-written shapes): the history as a test sees it, and the six
 * setups every case runs in.
 *
 * Every entry carries its index (`__i`), so the place after a traversal
 * is known, a small Navigation API can answer from it, and a failure can
 * print every entry with its marks. Traversals are counted by who made
 * them: the reader's (`user.back()`, `user.forward()`) or the code's
 * (`history.back()`, `history.go()`), so a test can tell that the module
 * made none.
 *
 * Import it once per test file, statically: it wraps `window.history`
 * when it loads.
 */

export const model = {
  /** Where the page stands. */
  index: 0,
  /** Every entry's URL and state, by index. */
  urls: [] as string[],
  states: [] as (Record<string, unknown> | null)[],
  /** Whether `window.navigation` exists. */
  fake: false,
  /** Traversals made by code (not by `user`) since the test last reset it. */
  codeMoves: 0,
  /** popstate events since the test last reset it. */
  pops: 0,
  /** The fake Navigation API's traverseTo fails (the entry is gone). */
  traverseFails: false,
};

const history = window.history;
const rawPush = history.pushState.bind(history);
const rawReplace = history.replaceState.bind(history);
const rawBack = history.back.bind(history);
const rawForward = history.forward.bind(history);
const rawGo = history.go.bind(history);

history.pushState = function (data, unused, url) {
  model.index += 1;
  const state = { ...((data as object) ?? {}), __i: model.index };
  rawPush(state, unused, url);
  model.urls.length = model.index;
  model.states.length = model.index;
  model.urls.push(window.location.href);
  model.states.push(state);
};
history.replaceState = function (data, unused, url) {
  const state = { ...((data as object) ?? {}), __i: model.index };
  rawReplace(state, unused, url);
  model.urls[model.index] = window.location.href;
  model.states[model.index] = state;
};
const testPush = history.pushState;
const testReplace = history.replaceState;
history.back = () => {
  model.codeMoves += 1;
  rawBack();
};
history.forward = () => {
  model.codeMoves += 1;
  rawForward();
};
history.go = (delta?: number) => {
  model.codeMoves += 1;
  rawGo(delta);
};

/** The fake Navigation API's `navigate` listeners. */
const navigateListeners = new Set<(event: Event) => void>();

/**
 * A traversal as the Navigation API announces it: a `navigate` event
 * (cancelable when `cancelable`) to the entry `delta` away; it happens
 * unless a listener cancelled it. Only with the fake Navigation API.
 */
function traverse(delta: number, cancelable: boolean): boolean {
  const index = model.index + delta;
  const event = Object.assign(new Event("navigate", { cancelable }), {
    navigationType: "traverse",
    destination: { index, key: String(index), url: model.urls[index] },
  });
  for (const listener of [...navigateListeners]) listener(event);
  if (event.defaultPrevented) return false;
  rawGo(delta);
  return true;
}

/** The reader's own Back and Forward (the browser's buttons). */
export const user = {
  back: () => rawBack(),
  forward: () => rawForward(),
  /**
   * A jump through the history list, `delta` entries away: with the
   * fake Navigation API announced first (and held where a listener
   * cancels it, when the browser lets it: `cancelable`); returns
   * whether the jump happened.
   */
  jump: (delta: number, cancelable = true): boolean => {
    if (model.fake) return traverse(delta, cancelable);
    rawGo(delta);
    return true;
  },
};

// First, so the index is known before any other listener runs.
window.addEventListener("popstate", () => {
  model.pops += 1;
  const index = (window.history.state as { __i?: number } | null)?.__i;
  if (typeof index === "number") model.index = index;
});

const fakeNavigation = {
  get currentEntry() {
    return { index: model.index };
  },
  entries: () => model.urls.map((url) => ({ sameDocument: true, url })),
  addEventListener(type: string, listener: (event: Event) => void) {
    if (type === "navigate") navigateListeners.add(listener);
  },
  removeEventListener(type: string, listener: (event: Event) => void) {
    if (type === "navigate") navigateListeners.delete(listener);
  },
  /** The code's own jump: announced as the browser would, not held. */
  traverseTo(key: string) {
    model.codeMoves += 1;
    if (model.traverseFails) {
      const finished = Promise.reject(new Error("aborted"));
      finished.catch(() => {});
      return { finished };
    }
    traverse(Number(key) - model.index, false);
    return { finished: Promise.resolve() };
  },
};
Object.defineProperty(window, "navigation", {
  configurable: true,
  get: () => (model.fake ? fakeNavigation : undefined),
});

/** Back to the test's own layer only: no module wrapper, no router. */
function resetHistoryLayers() {
  navigateListeners.clear();
  history.pushState = testPush;
  history.replaceState = testReplace;
  delete (history as unknown as Record<symbol, unknown>)[
    Symbol.for("netrics.leaveGuard.history")
  ];
}

/**
 * A copy of Next.js 16's history patch (app-router.js, its useEffect):
 * a write without the router's state gets the router's state copied in;
 * the router's own writes (`__NA`) pass as they are.
 */
function installNextPatch() {
  const push = history.pushState.bind(history);
  const replace = history.replaceState.bind(history);
  const copy = (data: unknown) => {
    const next = { ...((data as object) ?? {}) } as Record<string, unknown>;
    const now = history.state as Record<string, unknown> | null;
    if (now?.__PRIVATE_NEXTJS_INTERNALS_TREE)
      next.__PRIVATE_NEXTJS_INTERNALS_TREE =
        now.__PRIVATE_NEXTJS_INTERNALS_TREE;
    if (now?.__NA) next.__NA = now.__NA;
    return next;
  };
  history.pushState = function (data, unused, url) {
    const own = data as Record<string, unknown> | null;
    if (own?.__NA || own?._N) return push(data, unused, url);
    return push(copy(data), unused, url);
  };
  history.replaceState = function (data, unused, url) {
    const own = data as Record<string, unknown> | null;
    if (own?.__NA || own?._N) return replace(data, unused, url);
    return replace(copy(data), unused, url);
  };
}

/**
 * How the page's history is layered: Next's patch not at all, outside
 * the module's wrapper (the module loaded first, the router patched
 * after) or inside it; with or without the Navigation API.
 */
export type Setup = {
  name: string;
  order: "none" | "next-outside" | "module-outside";
  navigation: boolean;
};
export const SETUPS: Setup[] = (
  ["none", "next-outside", "module-outside"] as const
).flatMap((order) =>
  [false, true].map((navigation) => ({
    name: `${order === "none" ? "no Next patch" : order === "next-outside" ? "Next's patch outside the module's" : "the module's wrapper outside Next's"}, ${navigation ? "with" : "without"} the Navigation API`,
    order,
    navigation,
  })),
);

/** What Next.js keeps in an entry. */
export const ROUTER_STATE = {
  __NA: true,
  __PRIVATE_NEXTJS_INTERNALS_TREE: "tree",
};

/**
 * A history for one run: `entries` (the first replaces where the page
 * stands, the others are pushed, as the router would), then `load`
 * (which imports a fresh guard module), with Next's patch in the
 * setup's order around it.
 */
export async function startHistory<T>(
  setup: Setup,
  entries: string[],
  load: () => Promise<T>,
): Promise<T> {
  model.fake = setup.navigation;
  resetHistoryLayers();
  entries.forEach((href, i) => {
    if (i === 0) history.replaceState(ROUTER_STATE, "", href);
    else history.pushState(ROUTER_STATE, "", href);
  });
  if (setup.order === "module-outside") installNextPatch();
  const loaded = await load();
  if (setup.order === "next-outside") installNextPatch();
  model.codeMoves = 0;
  model.pops = 0;
  model.traverseFails = false;
  return loaded;
}

/** The router's write to the current entry, as Next.js makes it. */
export function routerReplace(href = window.location.href) {
  history.replaceState({ __NA: true }, "", href);
  window.dispatchEvent(new Event("model-navigation"));
}
/** The router's push (a link, `router.push`). */
export function routerPush(href: string) {
  history.pushState({ __NA: true }, "", href);
  window.dispatchEvent(new Event("model-navigation"));
}

/** Every entry with the guard's marks, for a failure's message. */
export function describeHistory(): string {
  return model.urls
    .map((href, i) => {
      const url = new URL(href);
      const marks = Object.entries(model.states[i] ?? {})
        .filter(([key]) => key.startsWith("netrics"))
        .map(
          ([key, value]) =>
            `${key.replace(/^netrics(LeaveGuard|Entry|Page)?/, "") || "Extra"}=${JSON.stringify(value)}`,
        )
        .join(" ");
      return `${i === model.index ? ">" : " "}${i} ${url.pathname}${url.search} ${marks}`;
    })
    .join("\n");
}
