/**
 * The mark of a Studio error that happened before the dashboard was read
 * (the membership or the dashboard read failed, in `load.ts`): its digest
 * starts with this, so `error.tsx` offers "Back to dashboards" instead of
 * "Back to the dashboard". A module of its own, without server imports,
 * so the error boundary (a client component) can read it.
 */
export const STUDIO_UNREAD_DIGEST = "studio-unread";

/** Whether a Studio error's digest says the dashboard was never read. */
export function dashboardUnread(digest: string | undefined): boolean {
  return digest?.startsWith(`${STUDIO_UNREAD_DIGEST}-`) ?? false;
}
