import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";

import { getT } from "@/lib/i18n/server";

import { GallerySection } from "../section";

/** Banner in every tone, with and without text and action. */
export async function BannersSection() {
  const t = await getT("gallery.banners");
  return (
    <GallerySection name="banners" heading={t("heading")}>
      <Banner tone="warning" title={t("warningTitle")}>
        {t("warningText")}
      </Banner>
      <Banner
        tone="error"
        title={t("errorTitle")}
        action={
          <Button size="small" variant="secondary" icon="refresh">
            {t("retry")}
          </Button>
        }
      >
        {t("errorText")}
      </Banner>
      <Banner tone="info" title={t("infoTitle")} />
      <Banner
        tone="warning"
        title={t("longTitle")}
        action={
          <Button size="small" variant="secondary">
            {t("longAction")}
          </Button>
        }
      />
    </GallerySection>
  );
}
