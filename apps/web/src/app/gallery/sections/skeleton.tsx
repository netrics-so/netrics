import { Skeleton } from "@netrics/ui/components/skeleton";

import { getT } from "@/lib/i18n/server";

import { GallerySection } from "../section";

/** Loading placeholders: text lines and a tile. */
export async function SkeletonSection() {
  const t = await getT("gallery.skeleton");
  return (
    <GallerySection name="skeleton" heading={t("heading")}>
      <div className="flex flex-col gap-2.5">
        <Skeleton className="w-3/5" />
        <Skeleton />
        <Skeleton className="w-4/5" />
      </div>
      <Skeleton className="h-20 rounded-card" />
    </GallerySection>
  );
}
