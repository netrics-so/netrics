import { Button } from "@netrics/ui/components/button";
import { EmptyState } from "@netrics/ui/components/empty-state";

import { getT } from "@/lib/i18n/server";

import { GallerySection } from "../section";

/** EmptyState in full, and with a title only. */
export async function EmptyStateSection() {
  const t = await getT("gallery.emptyState");
  return (
    <GallerySection name="empty-state" heading={t("heading")}>
      <EmptyState
        icon="plug"
        title={t("title")}
        description={t("description")}
        action={<Button icon="plus">{t("action")}</Button>}
      />
      <EmptyState icon="inbox" title={t("bareTitle")} />
      <EmptyState icon="refresh" title={t("longTitle")} />
    </GallerySection>
  );
}
