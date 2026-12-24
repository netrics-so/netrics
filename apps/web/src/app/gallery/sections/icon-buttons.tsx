import { IconButton } from "@netrics/ui/components/icon-button";

import { getT } from "@/lib/i18n/server";

import {
  GalleryGroup,
  GalleryRow,
  GallerySection,
  GalleryState,
} from "../section";

/** IconButton in both variants and its states; each label is its tooltip. */
export async function IconButtonsSection() {
  const t = await getT("gallery.iconButtons");
  const s = await getT("gallery.states");
  return (
    <GallerySection name="icon-buttons" heading={t("heading")}>
      <GalleryGroup label={t("surface")}>
        <GalleryRow>
          <IconButton icon="pencil" label={t("edit")} />
          {/* With its shortcut in the tooltip (shortcut). */}
          <IconButton icon="refresh" label={t("refresh")} shortcut="⌘R" />
          <IconButton icon="settings" label={t("settings")} />
        </GalleryRow>
      </GalleryGroup>
      <GalleryGroup label={t("ghost")}>
        <GalleryRow>
          <IconButton icon="more" label={t("more")} variant="ghost" />
          <IconButton icon="close" label={t("close")} variant="ghost" />
          <IconButton icon="trash" label={t("remove")} variant="ghost" />
        </GalleryRow>
      </GalleryGroup>
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
        <GalleryState caption={s("focused")}>
          <IconButton icon="pencil" label={t("edit")} data-force-focus />
        </GalleryState>
        <GalleryState caption={s("focused")}>
          <IconButton
            icon="close"
            label={t("close")}
            variant="ghost"
            data-force-focus
          />
        </GalleryState>
        <GalleryState caption={s("disabled")}>
          <IconButton icon="refresh" label={t("refresh")} disabled />
        </GalleryState>
      </div>
    </GallerySection>
  );
}
