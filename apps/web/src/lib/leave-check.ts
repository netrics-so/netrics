/*
 * Leaving the page from code (the command palette's navigation, signing
 * out): the pages with unsaved changes ask first, the same question they
 * ask for a link (lib/leave-guard.ts, which registers here while it is
 * mounted and asks while it is dirty). Links are guarded by that hook's
 * own click listener; code that navigates calls `confirmLeave()` and goes
 * on only when it resolves true.
 */

/** Resolves true when the page may be left (nothing to lose, or "Leave"). */
export type LeaveCheck = () => Promise<boolean>;

const checks = new Set<LeaveCheck>();

/** Registers a check; returns its removal. */
export function registerLeaveCheck(check: LeaveCheck): () => void {
  checks.add(check);
  return () => {
    checks.delete(check);
  };
}

/**
 * Asks every registered check in turn; false as soon as one says stay
 * (later ones are not asked). True when none is registered.
 */
export async function confirmLeave(): Promise<boolean> {
  for (const check of [...checks]) {
    if (!(await check())) return false;
  }
  return true;
}
