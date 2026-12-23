import { getT } from "@/lib/i18n/server";

import { GalleryGroup, GallerySection } from "../section";
import {
  NumberFieldStates,
  SegmentStates,
  SliderStates,
} from "./inspector-controls-examples";

/**
 * The inspector's controls: NumberField (empty, with a unit, at both
 * limits, an unfinished value, disabled), Slider, and SegmentedControl
 * with icons and full width on phones.
 */
export async function InspectorControlsSection() {
  const t = await getT("gallery.inspectorControls");
  return (
    <GallerySection name="inspector-controls" heading={t("heading")}>
      <GalleryGroup label={t("numbers")}>
        <NumberFieldStates />
      </GalleryGroup>
      <GalleryGroup label={t("sliders")}>
        <SliderStates />
      </GalleryGroup>
      <GalleryGroup label={t("segments")}>
        <SegmentStates />
      </GalleryGroup>
    </GallerySection>
  );
}
