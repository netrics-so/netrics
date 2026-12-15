import { getT } from "@/lib/i18n/server";

import { GallerySection } from "../section";
import { ColorFieldStates } from "./color-field-examples";

/**
 * ColorField as the theme editor uses it: valid, an unfinished value
 * typed (the swatch keeps the last colour), a contrast error, disabled,
 * read-only and a long label.
 */
export async function ColorFieldSection() {
  const t = await getT("gallery.colorField");
  return (
    <GallerySection name="color-field" heading={t("heading")}>
      <ColorFieldStates />
    </GallerySection>
  );
}
