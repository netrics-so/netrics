/*
 * Add source's browser-Back guard (plan Task 19), as a pure rule. The
 * wizard keeps its drafts across steps, so Back between steps loses
 * nothing; Back loses work only when it leaves the wizard (from its first
 * history entry, with a typed draft) or leaves a step whose own form holds
 * work the wizard cannot keep (Apple Ads' setup, FinishSetup), whatever
 * entry that step is on. The guard (useLeaveGuard's `history`) then
 * stands for the entry the page is on: `entryKey` names it, and a new key
 * arms it there anew.
 */

export type BackGuardInput = {
  /** The source exists: nothing is left to lose. */
  created: boolean;
  /** The current step's own form has unsaved work (UnsavedWorkScope). */
  stepDirty: boolean;
  /** Something was typed into a draft (kept by the wizard). */
  draftDirty: boolean;
  /** The page stands on the wizard's first history entry. */
  atFirstEntry: boolean;
  /** The current step's identity: step, connector, connection. */
  entry: string;
};

export function backGuard(input: BackGuardInput): {
  guarded: boolean;
  entryKey: string | null;
} {
  const guarded =
    !input.created &&
    (input.stepDirty || (input.draftDirty && input.atFirstEntry));
  return {
    guarded,
    entryKey: guarded
      ? `${input.entry}|${input.atFirstEntry ? "first" : "later"}`
      : null,
  };
}

/** A history entry: its Navigation API index (null without it), its URL. */
export type HistoryEntry = { index: number | null; href: string };

/**
 * Whether the page stands on the wizard's first history entry, for this
 * render (nothing held from an earlier one). The Back guard's own extra
 * entry above it counts as it: armed there, the page stands one entry
 * above, and a search typed there changes that entry's URL, not what it
 * is. `guardBase`: the entry the guard stands for, while the page stands
 * on its extra entry (lib/leave-guard `guardEntryBase`). Before the first
 * entry is noted (the first render), the page is on it.
 */
export function onFirstEntry(input: {
  first: HistoryEntry | null;
  here: HistoryEntry;
  guardBase: { index: number | null; href?: string } | null;
}): boolean {
  const { first, here, guardBase } = input;
  if (!first) return true;
  const entry: HistoryEntry = guardBase
    ? { index: guardBase.index, href: guardBase.href ?? here.href }
    : here;
  if (entry.index !== null && first.index !== null)
    return entry.index === first.index;
  return entry.href === first.href;
}
