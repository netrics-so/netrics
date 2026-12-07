import { getT } from "@/lib/i18n/server";

import { GallerySection } from "../section";
import { NotificationsExamples } from "./notifications-examples";

/**
 * The search pill's notifications, working as in the shell: the pill in a
 * strip like the top bar, the bar at the bottom below 900 px, and buttons
 * that notify as pages do. The shell journeys and visual checks drive it
 * (e2e/shell-notifications.spec.ts, e2e/visual/shell.visual.spec.ts).
 */
export async function NotificationsSection() {
  const t = await getT("gallery.notifications");
  return (
    <GallerySection name="notifications" heading={t("heading")}>
      <p className="m-0 text-ink-muted">{t("hint")}</p>
      <NotificationsExamples />
    </GallerySection>
  );
}
