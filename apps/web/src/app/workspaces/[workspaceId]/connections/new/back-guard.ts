/*
 * Add source's browser-Back guard (plan Task 19), as a pure rule. The
 * wizard keeps its drafts across steps, so Back between steps loses
 * nothing; Back loses work only when it leaves the wizard (a typed draft,
 * and the entry below is not the wizard's: lib/leave-guard
 * `backLeavesPage`) or leaves a step whose own form holds work the wizard
 * cannot keep (Apple Ads' setup, FinishSetup), whatever entry that step
 * is on. The guard (useLeaveGuard's `history`) then stands for the step
 * the page shows: `entryKey` names it, and a new key arms it anew on the
 * entry the page stands on.
 */

export type BackGuardInput = {
  /** The source exists: nothing is left to lose. */
  created: boolean;
  /** The current step's own form has unsaved work (UnsavedWorkScope). */
  stepDirty: boolean;
  /** Something was typed into a draft (kept by the wizard). */
  draftDirty: boolean;
  /** Browser Back from where the page stands leaves the wizard. */
  backLeaves: boolean;
  /** The current step's identity: step, connector, connection. */
  entry: string;
};

export function backGuard(input: BackGuardInput): {
  guarded: boolean;
  entryKey: string | null;
} {
  const guarded =
    !input.created &&
    (input.stepDirty || (input.draftDirty && input.backLeaves));
  return {
    guarded,
    entryKey: guarded ? input.entry : null,
  };
}
