import { getT } from "@/lib/i18n/server";

import { GalleryGroup, GallerySection } from "../section";
import { LongPanel, SectionsPanel, ShortPanel } from "./inspector-examples";

/**
 * InspectorPanel and InspectorSection as the Studio docks them: a short
 * panel and a long one (tabs, a note, a cut title, a pinned footer under
 * a scrolling body) at the laptop's 304 px, and collapsible sections at
 * the widest 480 px.
 */
export async function InspectorPanelsSection() {
  const t = await getT("gallery.inspector");
  return (
    <GallerySection name="inspector" heading={t("heading")}>
      <div className="flex min-w-0 flex-wrap items-start gap-x-8 gap-y-8">
        <div className="w-full max-w-76">
          <GalleryGroup label={t("short")}>
            <ShortPanel />
          </GalleryGroup>
        </div>
        <div className="w-full max-w-76">
          <GalleryGroup label={t("long")}>
            <LongPanel />
          </GalleryGroup>
        </div>
        <div className="w-full max-w-120">
          <GalleryGroup label={t("wide")}>
            <SectionsPanel />
          </GalleryGroup>
        </div>
      </div>
    </GallerySection>
  );
}
