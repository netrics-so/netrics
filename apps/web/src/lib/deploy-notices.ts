import type { WebTranslator } from "@/lib/i18n/catalogs";
import type { Notice } from "@/lib/notify/notice-queue";

/**
 * The two notices of a new deployment (spec "Notices outside the shell,
 * and the new deployment notice"). Pure, so they can be shown without a
 * deployment (/gallery/outside-shell): components/deploy-watcher says
 * them when lib/deploy-skew decides.
 *
 * - `reloading`: progress, for the NOTICE_DELAY_MS before the page
 *   reloads by itself.
 * - `waiting`: someone was typing, so the new version loads with the next
 *   page; sticky (no timeout) with "Reload now", which `reloadNow` does
 *   (through the leave guard's question in the app).
 */
export function deployNotices(
  t: WebTranslator<"shell">,
  reloadNow: () => void,
): { reloading: Notice; waiting: Notice } {
  return {
    reloading: { kind: "progress", title: t("deployNotice.reloading") },
    waiting: {
      kind: "info",
      title: t("deployNotice.waiting"),
      sticky: true,
      action: { label: t("deployNotice.reloadNow"), onAction: reloadNow },
    },
  };
}
