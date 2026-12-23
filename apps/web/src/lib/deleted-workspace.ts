/*
 * The notice after deleting a workspace (spec "Settings"): deleting ends
 * in a full load of `/`, which drops the page's notices, so the deleted
 * workspace's name waits for the next page in this tab's sessionStorage
 * as a one-shot value, and the first workspace page of the same person
 * takes it (and with it, removes it) and says "{workspace} was deleted."
 * once. Nothing goes into a URL or a history entry, so Back and a reload
 * do not say it again. It is the person's own value: another account
 * signed in in this tab afterwards never sees it (the user id must
 * match), and one that was never taken (the load failed) is dropped
 * after a short time.
 */

const KEY = "netrics.deletedWorkspace";

/** How long a kept name waits for its page, in milliseconds. */
export const DELETED_WORKSPACE_TTL_MS = 2 * 60_000;

type Kept = { name: string; userId: string; at: number };

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

/** Keeps the deleted workspace's name for the next page of `userId`. */
export function keepDeletedWorkspace(
  name: string,
  userId: string,
  now = Date.now(),
): void {
  try {
    storage()?.setItem(
      KEY,
      JSON.stringify({ name, userId, at: now } satisfies Kept),
    );
  } catch {
    // No storage (private mode, full): the notice is not said.
  }
}

/**
 * Drops a kept name unread: signing out ends the person's use of the tab
 * (useSignOut, the invitation's sign-out), so the name of a workspace
 * they deleted does not stay in its storage for whoever comes next.
 */
export function forgetDeletedWorkspace(): void {
  try {
    storage()?.removeItem(KEY);
  } catch {
    // No storage: nothing kept.
  }
}

/**
 * The deleted workspace's name for `userId`, once: the value is removed
 * whoever reads it. Null when there is none, it is someone else's, or it
 * waited too long.
 */
export function takeDeletedWorkspace(
  userId: string,
  now = Date.now(),
): string | null {
  const store = storage();
  if (!store) return null;
  let raw: string | null;
  try {
    raw = store.getItem(KEY);
    if (raw !== null) store.removeItem(KEY);
  } catch {
    return null;
  }
  if (raw === null) return null;
  try {
    const kept = JSON.parse(raw) as Partial<Kept>;
    if (
      typeof kept.name !== "string" ||
      kept.userId !== userId ||
      typeof kept.at !== "number" ||
      now - kept.at < 0 ||
      now - kept.at > DELETED_WORKSPACE_TTL_MS
    )
      return null;
    return kept.name;
  } catch {
    return null;
  }
}
