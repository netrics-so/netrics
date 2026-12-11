/*
 * Leaving the page from code (the command palette's navigation, signing
 * out): the pages with unsaved changes ask first, the same question they
 * ask for a link (lib/leave-guard.ts, which registers here while it is
 * mounted). Links are guarded by that hook's own click listener; code
 * that navigates calls `confirmLeave()` and goes on only when it
 * resolves true.
 *
 * However many forms of a page are dirty (a settings tab has one per
 * card), the person is asked once: the first dirty check asks, and its
 * answer counts for all of them.
 */

/** One guarded part of a page. */
export interface LeaveCheck {
  /** Whether leaving now would lose unsaved changes. */
  dirty(): boolean;
  /** Asks the person; resolves true for "Leave". */
  ask(): Promise<boolean>;
  /** The page is being left (this check's question or another's said so). */
  left?(): void | Promise<void>;
}

const checks = new Set<LeaveCheck>();

/** Registers a check; returns its removal. */
export function registerLeaveCheck(check: LeaveCheck): () => void {
  checks.add(check);
  return () => {
    checks.delete(check);
  };
}

/** The registered checks with unsaved changes, in registration order. */
export function dirtyChecks(): LeaveCheck[] {
  return [...checks].filter((check) => check.dirty());
}

/** Tells every dirty check that the page is being left. */
export async function announceLeave(dirty = dirtyChecks()): Promise<void> {
  for (const check of dirty) await check.left?.();
}

/** Whether `element` can take the focus back: still in the page. */
function usable(element: Element | null): element is HTMLElement {
  return (
    element instanceof HTMLElement &&
    element.isConnected &&
    element !== document.body
  );
}

/** Waits until no modal question is shown (its exit included), briefly. */
async function questionGone(): Promise<void> {
  if (typeof document === "undefined") return;
  for (let i = 0; i < 60; i++) {
    if (!document.querySelector('[data-slot="modal"]')) return;
    await new Promise((resolve) => setTimeout(resolve, 16));
  }
}

/**
 * Asks once whether the page may be left: true when nothing is dirty or
 * on "Leave" (every dirty check then hears `left`), false on "Stay",
 * with no second question. After "Stay" the focus is back on the element
 * that had it when asked; where that is gone (the palette closed), on
 * `returnFocusTo` (the palette's trigger), unless the dialog already put
 * it somewhere in the page.
 */
export async function confirmLeave(
  options: { returnFocusTo?: HTMLElement | null } = {},
): Promise<boolean> {
  const dirty = dirtyChecks();
  const first = dirty[0];
  if (!first) return true;
  const before =
    typeof document === "undefined" ? null : document.activeElement;
  const leave = await first.ask();
  if (leave) {
    await announceLeave(dirty);
    return true;
  }
  await questionGone();
  if (!usable(document.activeElement)) {
    const target = usable(before)
      ? before
      : usable(options.returnFocusTo ?? null)
        ? options.returnFocusTo!
        : null;
    target?.focus();
  }
  return false;
}
