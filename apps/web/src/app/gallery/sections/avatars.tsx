import { Avatar } from "@netrics/ui/components/avatar";

import { getT } from "@/lib/i18n/server";

import { GalleryRow, GallerySection } from "../section";

/** Avatar initials in both sizes; one-word names give two letters. */
export async function AvatarsSection() {
  const t = await getT("gallery.avatars");
  return (
    <GallerySection name="avatars" heading={t("heading")}>
      <GalleryRow>
        <Avatar name={t("person")} />
        <Avatar name={t("other")} />
        <Avatar name={t("workspace")} />
        <Avatar name={t("person")} size="small" />
        <Avatar name={t("other")} size="small" />
        <Avatar name={t("workspace")} size="small" />
      </GalleryRow>
    </GallerySection>
  );
}
