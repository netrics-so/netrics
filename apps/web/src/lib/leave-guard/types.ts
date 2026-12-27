"use client";

/** The shapes the leave guard's modules share: a history guard, a finished flow. */

/** A page's history guard (useLeaveGuard with `{ history: true }`). */
export type HistoryGuard = {
  depth: number;
  /** When it last became dirty: of one layer, the later is inner. */
  since: number;
  /** Follows the page's entries itself (entryKey): it arms on its own. */
  keyed: boolean;
  /**
   * The id of the entry where what it guards began: where it mounted,
   * or (with entryKey) where its key last changed. Back from a page
   * state above it loses nothing; Back from it does.
   */
  home: string | null;
  dirty: () => boolean;
  leaving: { current: boolean };
  ask: () => Promise<boolean>;
  leaveInPlace: () => (() => void) | undefined;
  alive: boolean;
  /** Ends the watch a Leave that landed on its own page set up. */
  stopWatching: (() => void) | null;
};

/** A finished flow (finishPageStates, finished.ts). */
export type Finished = {
  /** The family (home) of the page's states. */
  family: string;
  /** The page's path. */
  path: string;
  /** The entry that shows the finished flow. */
  id: string;
  /** Where the page stood last: its index (Navigation API) and id. */
  at: { index: number | null; id: string | null };
  /** Its queued steps and their give-up timers. */
  pops: Set<() => void>;
  timers: Set<ReturnType<typeof setTimeout>>;
};
