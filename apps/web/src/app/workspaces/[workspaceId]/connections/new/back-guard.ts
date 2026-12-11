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
