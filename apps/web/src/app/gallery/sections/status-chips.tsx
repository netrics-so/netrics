import { StatusChip } from "@netrics/ui/components/status-chip";

import { getT } from "@/lib/i18n/server";

import { GalleryRow, GallerySection } from "../section";

/** StatusChip in every tone. */
export async function StatusChipsSection() {
  const t = await getT("gallery.statusChips");
  return (
    <GallerySection name="status-chips" heading={t("heading")}>
      <GalleryRow>
        <StatusChip tone="ok">{t("ok")}</StatusChip>
        <StatusChip tone="warning">{t("warning")}</StatusChip>
        <StatusChip tone="error">{t("error")}</StatusChip>
        <StatusChip tone="neutral">{t("neutral")}</StatusChip>
      </GalleryRow>
    </GallerySection>
  );
}
