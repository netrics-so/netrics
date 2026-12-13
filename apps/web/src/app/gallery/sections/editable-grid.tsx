import { getT } from "@/lib/i18n/server";

import { GalleryGroup, GallerySection } from "../section";
import { EditableGridExamples } from "./editable-grid-examples";

/**
 * EditableGrid as the reference table editor uses it: a grid edited in
 * place (keys, paste, add and remove rows) in a box of fixed height, so
 * it scrolls with its header held; a duplicate key marked in a cell; a
 * long unbroken value cut; and a grid with no rows, its empty state
 * centred in the part that shows.
 */
export async function EditableGridSection() {
  const t = await getT("gallery.editableGrid");
  return (
    <GallerySection name="editable-grid" heading={t("heading")}>
      <GalleryGroup label={t("filled")}>
        <EditableGridExamples />
      </GalleryGroup>
      <GalleryGroup label={t("empty")}>
        <EditableGridExamples empty />
      </GalleryGroup>
    </GallerySection>
  );
}
