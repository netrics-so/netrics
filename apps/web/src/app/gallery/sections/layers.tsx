import { getT } from "@/lib/i18n/server";

import { GallerySection } from "../section";
import { LayersExamples } from "./layers-examples";

/**
 * Flyout, modal, dropdown menu and popover, opened by the buttons as on a
 * page. The visual check opens each one and takes the open layer.
 */
export async function LayersSection() {
  const t = await getT("gallery.layers");
  return (
    <GallerySection name="layers" heading={t("heading")}>
      <p className="m-0 text-ink-muted">{t("hint")}</p>
      <LayersExamples />
    </GallerySection>
  );
}
