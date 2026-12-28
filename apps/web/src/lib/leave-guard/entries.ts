"use client";

/**
 * Reading and writing history entries: the wrapper that keeps the marks
 * through the router's writes, and what an entry says about itself.
 */

import {
  BASE,
  type Finished,
  FROM,
  HOME,
  ID,
  memory,
  newId,
  SENTINEL,
  STALE,
  stateOf,
  STEP,
  text,
  UNDER,
  type Under,
} from "./model";

/*
 * The module's marks outlive the router's own writes. Next.js replaces
 * the current entry's state with router state only at every soft
 * navigation that replaces it (a router refresh, `router.replace`), and
 * would drop these marks (and any page's own, Data & measures' opener).
 * `history.replaceState` is wrapped once: a write that carries Next's
 * state (`__NA`) and stays on the same path keeps every key of the entry
 * that is not Next's. Next's own push to the same path (`router.push` to
 * another search) becomes a page state of the page: an id, its home and
 * where it came from. The module's own writes pass as they are
 * (`writing`). A wrapper, not a map keyed by the Navigation API's entry
 * key: the marks stay in the entry itself, so they survive a reload and
 * work in browsers without that API too.
 */
/**
 * What the one wrapper shares with the module instance that installed it
 * last: whether the module is writing, and how it reads an entry's home.
 * Kept on `history` itself, so a second instance of this module (a hot
 * reload, a test's fresh module) takes it over instead of leaving the
 * first instance's flag behind.
 */
type Shared = {
  writing: boolean;
  homeOfHere: () => string | null;
  /** The router wrote the current entry (its URL may have changed). */
  replaced: () => void;
  /** Somebody pushed an entry. */
  pushed: () => void;
};
const SHARED = Symbol.for("netrics.leaveGuard.history");
function shared(): Shared | null {
  if (typeof window === "undefined") return null;
  const history = window.history as History & { [SHARED]?: Shared };
  return history[SHARED] ?? null;
}
/**
 * The module's keys an entry keeps through in-place writes. STEP is the
 * one a router write may take away: an entry that lost it counts as one
 * Back leaves from (a question too many, never one too few).
 */
const MODULE_KEYS = [SENTINEL, BASE, FROM, ID, HOME, UNDER, STALE];
export function samePath(url: string | URL | null | undefined): boolean {
  if (url === null || url === undefined) return true;
  try {
    return (
      new URL(String(url), window.location.href).pathname ===
      window.location.pathname
    );
  } catch {
    return false;
  }
}
export function ownKeys(
  state: Record<string, unknown> | null,
  withStep = false,
) {
  const kept: Record<string, unknown> = {};
  for (const key of withStep ? [...MODULE_KEYS, STEP] : MODULE_KEYS)
    if (state?.[key] !== undefined) kept[key] = state[key];
  return kept;
}
function keepMarks() {
  if (typeof window === "undefined") return;
  const history = window.history as History & { [SHARED]?: Shared };
  const existing = history[SHARED];
  if (existing) {
    // Installed by an earlier instance: this one takes the hooks over.
    existing.writing = false;
    existing.homeOfHere = homeOfHere;
    existing.replaced = followSentinel;
    existing.pushed = pushedHere;
    return;
  }
  const state: Shared = {
    writing: false,
    homeOfHere,
    replaced: followSentinel,
    pushed: pushedHere,
  };
  history[SHARED] = state;
  const replace = history.replaceState.bind(history);
  const push = history.pushState.bind(history);
  history.replaceState = function (data, unused, url) {
    if (
      !state.writing &&
      (data as Record<string, unknown> | null)?.__NA === true &&
      samePath(url)
    )
      data = { ...ownKeys(stateOf()), ...(data as object) };
    replace(data, unused, url);
    if (!state.writing) state.replaced();
  };
  history.pushState = function (data, unused, url) {
    if (
      !state.writing &&
      (data as Record<string, unknown> | null)?.__NA === true &&
      samePath(url)
    ) {
      const home = state.homeOfHere();
      data = {
        ...(data as object),
        [STEP]: true,
        [FROM]: window.location.href,
        [ID]: newId(),
        ...(home ? { [HOME]: home } : {}),
      };
    }
    push(data, unused, url);
    state.pushed();
  };
}
keepMarks();

/**
 * The live extra entry's URL was changed in place: the guard keeps the
 * new one, so after a Back question the page and its URL still agree.
 */
export function followSentinel() {
  if (memory.sentinel && onSentinel())
    memory.sentinel = { ...memory.sentinel, href: window.location.href };
}

/** Nothing lies above the extra entry pushed last (memory.topToken). */
function notOnTop() {
  memory.topToken = null;
}
/**
 * Somebody pushed an entry: it is not on top, and a finished flow stands
 * on the new entry (not from a popstate listener: the flow compares the
 * entry a traversal lands on with the one it left).
 */
function pushedHere() {
  notOnTop();
  if (memory.finished) standHere(memory.finished);
}
if (typeof window !== "undefined")
  window.addEventListener("popstate", notOnTop);

/**
 * No entry lies above the extra entry `token` the page stands on, so
 * Forward goes nowhere: told by the Navigation API, else by the
 * module's own record.
 */
export function nothingAbove(token: string): boolean {
  const index = currentIndex();
  const entries = navigationApi()?.entries?.();
  if (index !== null && entries) return entries.length - 1 === index;
  return memory.topToken === token;
}

/** The module's own history writes: the wrapper lets them pass. */
export function write(
  kind: "push" | "replace",
  data: Record<string, unknown> | null,
  url?: string,
) {
  const flags = shared();
  if (flags) flags.writing = true;
  try {
    if (kind === "push") window.history.pushState(data, "", url);
    else if (url === undefined) window.history.replaceState(data, "");
    else window.history.replaceState(data, "", url);
  } finally {
    if (flags) flags.writing = false;
  }
}

/** A history entry as the Navigation API tells it. */
export type HistoryEntryBelow = { sameDocument: boolean; url: string | null };

/** The Navigation API, where the browser has it. */
export function navigationApi() {
  return (
    window as unknown as {
      navigation?: {
        currentEntry?: { index: number } | null;
        entries?: () => HistoryEntryBelow[];
        addEventListener?: (
          type: string,
          listener: (event: Event) => void,
        ) => void;
        removeEventListener?: (
          type: string,
          listener: (event: Event) => void,
        ) => void;
        traverseTo?: (
          key: string,
        ) => { finished?: Promise<unknown> } | undefined;
      };
    }
  ).navigation;
}

/** The Navigation API's place in the history, where the browser has it. */
export function currentIndex(): number | null {
  const index = navigationApi()?.currentEntry?.index;
  return typeof index === "number" && index >= 0 ? index : null;
}

/** Whether an entry marks itself as put above another entry of its page. */
export function isStep(state: Record<string, unknown> | null): boolean {
  // A guard's extra entry left in the history is one too: it was put
  // above its base, an entry of the same page.
  return (
    state?.[STEP] === true ||
    typeof state?.[SENTINEL] === "string" ||
    typeof state?.[STALE] === "string"
  );
}

/** An extra entry's record of its base. */
export function underOf(state: Record<string, unknown> | null): Under {
  const value = (state?.[UNDER] ?? {}) as Record<string, unknown>;
  return {
    id: text(value.id),
    home: text(value.home),
    from: text(value.from),
    step: value.step === true,
    href: text(value.href),
    twin: text(value.twin),
  };
}

/** The current entry's id and home; an entry without them gets them. */
export function placeOfHere(): { id: string; home: string } {
  const below = underHere();
  if (below?.id) return { id: below.id, home: below.home ?? below.id };
  const state = stateOf();
  const id = text(state?.[ID]);
  if (id) return { id, home: text(state?.[HOME]) ?? id };
  const fresh = newId();
  write("replace", { ...(state ?? {}), [ID]: fresh, [HOME]: fresh });
  return { id: fresh, home: fresh };
}

/**
 * On a guard's extra entry, live or dead: what it knows of the entry
 * below it. Null on any other entry.
 */
export function underHere(): Under | null {
  if (memory.sentinel && onSentinel()) return memory.under;
  return deadExtraToken() === null ? null : underOf(stateOf());
}

/**
 * The page stands on a dead extra entry that still shows what its floor
 * shows (its URL was not changed in place since): a twin of the floor,
 * so it can stand for it. One whose URL changed is a page state of its
 * own; only Back from it still goes on past its floor.
 */
export function onDeadTwin(): boolean {
  return (
    deadExtraToken() !== null &&
    underOf(stateOf()).href === window.location.href
  );
}

/** The home the current entry shares, without marking it. */
export function homeOfHere(): string | null {
  const below = underHere();
  if (below) return below.home ?? below.id;
  const state = stateOf();
  return text(state?.[HOME]) ?? text(state?.[ID]);
}

/**
 * The page stands on the base: by the history's index where the browser
 * tells it, else by the base's mark, else by the sentinel's URL without
 * the sentinel's mark (the router may have rewritten the base's state).
 */
export function onBase(): boolean {
  if (!memory.baseToken) return false;
  const index = currentIndex();
  if (index !== null && memory.baseIndex !== null)
    return index === memory.baseIndex;
  const state = stateOf();
  if (state?.[BASE] === memory.baseToken) return true;
  return (
    !!memory.sentinel &&
    window.location.href === memory.sentinel.href &&
    state?.[SENTINEL] !== memory.sentinel.token
  );
}

/** The page stands on an entry of `href`'s path. */
export function onPathOf(href: string): boolean {
  return (
    new URL(href, window.location.href).pathname === window.location.pathname
  );
}

/** The page stands on the sentinel. */
export function onSentinel(): boolean {
  if (!memory.sentinel) return false;
  const index = currentIndex();
  if (index !== null && memory.baseIndex !== null)
    return index === memory.baseIndex + 1;
  if (stateOf()?.[SENTINEL] === memory.sentinel.token) return true;
  return (
    window.location.href === memory.sentinel.href &&
    stateOf()?.[BASE] !== memory.baseToken
  );
}

/**
 * The token of the current entry if it is an extra entry no guard holds
 * any more: a stale one, or a sentinel left behind by a Leave (reached
 * again by Forward). Back from it onto its base shows nothing new.
 */
export function deadExtraToken(): string | null {
  const state = stateOf();
  const stale = text(state?.[STALE]);
  if (stale) return stale;
  const left = text(state?.[SENTINEL]);
  return left && left !== memory.sentinel?.token ? left : null;
}

/** The current entry's id, as its own state or its extra entry tells. */
export function idHere(): string | null {
  const state = stateOf();
  const dead = deadExtraToken();
  return text(state?.[ID]) ?? (dead === null ? null : underOf(state).id);
}

/** Remembers where the page stands now, for the next traversal. */
export function standHere(flow: Finished) {
  flow.at = { index: currentIndex(), id: idHere() };
}
