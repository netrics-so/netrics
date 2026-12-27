import { IconButton } from "@netrics/ui/components/icon-button";

import { getT } from "@/lib/i18n/server";

import {
  GalleryGroup,
  GalleryRow,
  GallerySection,
  GalleryState,
} from "../section";

/**
 * IconButton in both variants and its states; each label is its tooltip
 * (with a second line, `description`, on one). A link (`asChild`) in
 * each variant's row, the same look on an `<a>`, and disabled with a
 * reason, an inert span. The rows keep the section's height, so its
 * neighbour in the gallery's grid (tooltip) does not move.
 */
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
          {/* A link (asChild): the same look on an <a>. */}
          <IconButton asChild icon="external-link" label={t("openPage")}>
            <a href="#gallery-icon-buttons-heading" />
          </IconButton>
        </GalleryRow>
      </GalleryGroup>
      <GalleryGroup label={t("ghost")}>
        <GalleryRow>
          <IconButton icon="more" label={t("more")} variant="ghost" />
          <IconButton icon="close" label={t("close")} variant="ghost" />
          <IconButton icon="trash" label={t("remove")} variant="ghost" />
          {/* A link (asChild), as the Studio's Back. */}
          <IconButton
            asChild
            icon="chevron-left"
            label={t("back")}
            variant="ghost"
          >
            <a href="#gallery-icon-buttons-heading" />
          </IconButton>
          {/* A second line in its tooltip (description). */}
          <IconButton
            icon="plus"
            label={t("addSlide")}
            description={t("addSlideDescription")}
            variant="ghost"
          />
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
        {/* A link disabled with a reason: an inert span, focusable. */}
        <GalleryState caption={s("disabledReason")}>
          <IconButton
            asChild
            icon="external-link"
            label={t("openPage")}
            disabled
            disabledReason={t("ownersOnly")}
          >
            <a href="#gallery-icon-buttons-heading" />
          </IconButton>
        </GalleryState>
      </div>
    </GallerySection>
  );
}
