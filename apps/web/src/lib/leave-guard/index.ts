"use client";

/**
 * Asks before unsaved changes are lost: at a link in the app, a reload,
 * leaving from code and (opt-in) browser Back. The model of Back and its
 * known limits are in model.ts; the hook in use-leave-guard.ts.
 */
export {
  LEAVE_GUARD_SELF,
  LeaveGuardLayer,
  leaveQuestion,
  leavesPage,
  UnsavedWorkScope,
} from "./contexts";
export type { HistoryEntryBelow } from "./entries";
export { releaseHistoryGuard } from "./extra-entry";
export { lastPopWasLeaveGuards } from "./back-guards";
export { finishPageStates, useFinishedPageStates } from "./finished";
export {
  backLeavesFrom,
  backLeavesPage,
  backPageState,
  pageStateFrom,
  pushPageState,
  replacePageState,
  subscribePageState,
  useBackLeavesPage,
  type SamePage,
} from "./page-state";
export { useLeaveGuard } from "./use-leave-guard";
