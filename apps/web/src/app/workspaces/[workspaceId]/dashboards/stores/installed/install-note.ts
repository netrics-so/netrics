import { scopeNeedsUpdateFirst, type StoreInstall } from "@/lib/store-updates";

/*
 * What an installed App Portfolio's page says about its apps (plan Task
 * 24), from the install list's entry alone. Pure, so the server page and
 * the tests share it.
 */

/**
 * - `unavailable`: no baseline (set up before templates had versions and a
 *   source deleted since); the server cannot plan a change of apps.
 * - `updateFirst`: a newer template version is reviewed first, the rule the
 *   server refuses a scope change by (store_template_update_available).
 * - `unpublished`: an update is open and some of its drafts are not
 *   published; the server refuses a new apply then (store_update_open).
 *   An open update whose drafts are all published (Copy, Compare, Switch
 *   screens, or one with nothing to publish) does not hold the apps.
 * - `appsFollow`: an update is offered that only follows changed apps
 *   (#709); the apps can change.
 */
export type InstallNote =
  "unavailable" | "updateFirst" | "unpublished" | "appsFollow" | null;

export function installNote(
  install: Pick<
    StoreInstall,
    "error" | "updateAvailable" | "newerVersion" | "openUpdate"
  >,
): InstallNote {
  if (install.error !== null) return "unavailable";
  if (scopeNeedsUpdateFirst(install)) return "updateFirst";
  if (install.openUpdate?.drafts.some((draft) => !draft.published))
    return "unpublished";
  if (install.updateAvailable) return "appsFollow";
  return null;
}

/** Whether the note keeps the Apps tab's choices as they are. */
export const locksApps = (note: InstallNote): boolean =>
  note === "unavailable" || note === "updateFirst" || note === "unpublished";
