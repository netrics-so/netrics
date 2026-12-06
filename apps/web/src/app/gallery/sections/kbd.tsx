import { Kbd } from "@netrics/ui/components/kbd";

import { getT } from "@/lib/i18n/server";

import { GallerySection } from "../section";

/** Keys and shortcuts as they appear next to commands. */
export async function KbdSection() {
  const t = await getT("gallery.kbd");
  return (
    <GallerySection name="kbd" heading={t("heading")}>
      <dl className="m-0 grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-3">
        <dt className="flex gap-1">
          <Kbd>⌘</Kbd>
          <Kbd>K</Kbd>
        </dt>
        <dd className="m-0 text-ink-muted">{t("search")}</dd>
        <dt className="flex gap-1">
          <Kbd>⌘</Kbd>
          <Kbd>.</Kbd>
        </dt>
        <dd className="m-0 text-ink-muted">{t("menu")}</dd>
      </dl>
    </GallerySection>
  );
}
