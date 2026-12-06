import { ICON_NAMES, Icon } from "@netrics/ui/components/icon";

import { getT } from "@/lib/i18n/server";

import { GalleryGroup, GalleryRow, GallerySection } from "../section";

const SIZES = [14, 16, 18, 20] as const;

/** Every icon of the set by its name, and the size scale. */
export async function IconsSection() {
  const t = await getT("gallery.icons");
  return (
    <GallerySection name="icons" heading={t("heading")}>
      <GalleryGroup label={t("set")}>
        <ul className="m-0 grid list-none grid-cols-2 gap-x-4 gap-y-3 p-0 phone:grid-cols-3">
          {ICON_NAMES.map((name) => (
            <li key={name} className="flex min-w-0 items-center gap-2 text-ink">
              <Icon name={name} size={18} />
              <code className="truncate font-mono text-xs text-ink-muted">
                {name}
              </code>
            </li>
          ))}
        </ul>
      </GalleryGroup>
      <GalleryGroup label={t("sizes")}>
        <GalleryRow>
          {SIZES.map((size) => (
            <span
              key={size}
              className="flex items-center gap-1.5 pr-3 text-ink"
            >
              <Icon name="bell" size={size} />
              <code className="font-mono text-xs text-ink-muted">{size}</code>
            </span>
          ))}
        </GalleryRow>
      </GalleryGroup>
    </GallerySection>
  );
}
