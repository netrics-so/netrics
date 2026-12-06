import { Avatar } from "@netrics/ui/components/avatar";

import { getT } from "@/lib/i18n/server";

import sampleAvatar from "../sample-avatar.svg";

import { GalleryRow, GallerySection } from "../section";

/**
 * Avatar in both sizes: initials (one-word names give two letters) and a
 * picture (a local sample, abstract shapes).
 */
export async function AvatarsSection() {
  const t = await getT("gallery.avatars");
  return (
    <GallerySection name="avatars" heading={t("heading")}>
      <GalleryRow>
        <Avatar name={t("person")} />
        <Avatar name={t("other")} src={sampleAvatar.src} />
        <Avatar name={t("other")} />
        <Avatar name={t("workspace")} />
        <Avatar name={t("person")} size="small" />
        <Avatar name={t("other")} src={sampleAvatar.src} size="small" />
        <Avatar name={t("other")} size="small" />
        <Avatar name={t("workspace")} size="small" />
      </GalleryRow>
    </GallerySection>
  );
}
