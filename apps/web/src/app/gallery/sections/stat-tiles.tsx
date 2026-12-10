import { StatTile, StatTileGroup } from "@netrics/ui/components/stat-tile";
import { StatusChip } from "@netrics/ui/components/status-chip";

import { getT } from "@/lib/i18n/server";

import { GalleryGroup, GallerySection } from "../section";
import { FilterTileStates, FilterTiles } from "./stat-tile-examples";

/**
 * StatTile with a description, with a trend, and bare, as a summary row;
 * then as filter tiles, a single choice as the Connected list uses them
 * ("All sources" pressed while no status is chosen), and a filter tile's
 * states: pressed, focused, focused and pressed, and an element as the
 * value (a cut <time> with valueText).
 */
export async function StatTilesSection() {
  const t = await getT("gallery.statTiles");
  return (
    <GallerySection name="stat-tiles" heading={t("heading")}>
      <GalleryGroup label={t("summary")}>
        <StatTileGroup label={t("summary")}>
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
        </StatTileGroup>
      </GalleryGroup>
      <GalleryGroup label={t("filters")}>
        <FilterTiles
          label={t("filtersLabel")}
          all={{ id: "all", label: t("all"), value: t("allValue") }}
          statuses={[
            {
              id: "healthy",
              label: t("healthy"),
              value: t("healthyValue"),
              tone: "ok",
            },
            {
              id: "warnings",
              label: t("warnings"),
              value: t("warningsValue"),
              tone: "warning",
            },
            {
              id: "failing",
              label: t("failing"),
              value: t("failingValue"),
              description: t("failingFilterNote"),
              tone: "error",
            },
          ]}
        />
      </GalleryGroup>
      <GalleryGroup label={t("states")}>
        <FilterTileStates
          label={t("states")}
          pressed={t("pressedState")}
          focused={t("focusedState")}
          focusedPressed={t("focusedPressedState")}
          value={t("warningsValue")}
          element={{
            label: t("lastSync"),
            value: t("lastSyncValue"),
            dateTime: "2026-12-09T14:05:00Z",
          }}
        />
      </GalleryGroup>
    </GallerySection>
  );
}
