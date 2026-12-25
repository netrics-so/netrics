import { StatusChip } from "@netrics/ui/components/status-chip";

import { getT } from "@/lib/i18n/server";

import { GalleryNarrow, GalleryRow, GallerySection } from "../section";

/** StatusChip in every tone, and busy (a ring in place of the dot). */
export async function StatusChipsSection() {
  const t = await getT("gallery.statusChips");
  const s = await getT("gallery.states");
  return (
    <GallerySection name="status-chips" heading={t("heading")}>
      <GalleryRow>
        <StatusChip tone="ok">{t("ok")}</StatusChip>
        <StatusChip tone="warning">{t("warning")}</StatusChip>
        <StatusChip tone="error">{t("error")}</StatusChip>
        <StatusChip tone="neutral">{t("neutral")}</StatusChip>
        <StatusChip tone="neutral" busy>
          {t("busy")}
        </StatusChip>
      </GalleryRow>
      <GalleryNarrow label={s("narrow")}>
        <StatusChip tone="warning">{t("long")}</StatusChip>
      </GalleryNarrow>
    </GallerySection>
  );
}
