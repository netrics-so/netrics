import { StatTile } from "@netrics/ui/components/stat-tile";
import { StatusChip } from "@netrics/ui/components/status-chip";

import { getT } from "@/lib/i18n/server";

import { GallerySection } from "../section";

/** StatTile with a description, with a trend, and bare, as a summary row. */
export async function StatTilesSection() {
  const t = await getT("gallery.statTiles");
  return (
    <GallerySection name="stat-tiles" heading={t("heading")}>
      <div className="grid grid-cols-1 gap-3 phone:grid-cols-2 wide:grid-cols-4">
        <StatTile
          label={t("sources")}
          value={t("sourcesValue")}
          description={t("sourcesNote")}
        />
        <StatTile
          label={t("revenue")}
          value={t("revenueValue")}
          description={t("revenueNote")}
          trend={
            <span className="font-semibold text-ok">{t("revenueTrend")}</span>
          }
        />
        <StatTile
          label={t("failing")}
          value={t("failingValue")}
          trend={<StatusChip tone="error">{t("failingTrend")}</StatusChip>}
        />
        <StatTile label={t("long")} value={t("longValue")} />
      </div>
    </GallerySection>
  );
}
