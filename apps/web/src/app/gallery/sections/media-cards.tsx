import { getT } from "@/lib/i18n/server";

import { GalleryGroup, GallerySection } from "../section";
import {
  CardExamples,
  ChoiceExamples,
  GridExamples,
  ThumbnailExamples,
} from "./media-cards-examples";

/**
 * SlideThumbnail, MediaCard and CardGrid: the cards of the Build area's
 * card grid pages (Dashboards, Themes, Templates). Snapped at phone,
 * tablet and laptop, not wide (gallery.visual.spec.ts).
 */
export async function MediaCardsSection() {
  const t = await getT("gallery.mediaCards");
  return (
    <GallerySection name="media-cards" heading={t("heading")}>
      <GalleryGroup label={t("thumbnails")}>
        <ThumbnailExamples />
      </GalleryGroup>
      <GalleryGroup label={t("cards")}>
        <CardExamples />
      </GalleryGroup>
      <GridExamples />
      <GalleryGroup label={t("choice")}>
        <ChoiceExamples />
      </GalleryGroup>
    </GallerySection>
  );
}
