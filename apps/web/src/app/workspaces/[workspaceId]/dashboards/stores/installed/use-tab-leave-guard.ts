"use client";

import { useT } from "@/lib/i18n/client";
import { useLeaveGuard } from "@/lib/leave-guard";

/**
 * The leave guard of a tab of an installed App Portfolio: it asks while
 * the tab's choices are unsaved, and while its save is on its way, in
 * words of their own (as the Developer products page asks while its
 * change runs). Leaving anyway during a save drops its outcome: the tab
 * that would tell it is gone. Returns the guard's dialog.
 */
export function useTabLeaveGuard(form: { dirty: boolean; saving: boolean }) {
  const t = useT("installedPortfolio");
  return useLeaveGuard(
    form.dirty || form.saving,
    form.saving ? t("leaveSaving") : t("unsaved"),
    { history: true },
  );
}
