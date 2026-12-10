import { Page } from "@netrics/ui/components/page";
import { Skeleton } from "@netrics/ui/components/skeleton";
import { Spinner } from "@netrics/ui/components/spinner";
import { StatTile, StatTileGroup } from "@netrics/ui/components/stat-tile";

import { getT } from "@/lib/i18n/server";

/**
 * A source's page while it arrives from another page (spec "Whole-page
 * states"): the header's, the tabs' and Overview's shapes, so nothing
 * jumps when it shows. A tab change keeps the shown page instead
 * (connection-tabs.tsx), so this shows on arrival only.
 */
export default async function ConnectionLoading() {
  const t = await getT("sources.connectionPage");
  return (
    <Page width="full" aria-busy="true">
      <div className="flex min-w-0 flex-col gap-3">
        <Skeleton className="h-3 w-24" />
        <div className="flex items-center gap-3">
          <Skeleton className="size-7" />
          <Skeleton className="h-7 w-full max-w-80" />
          <Spinner label={t("loading")} />
        </div>
        <Skeleton className="w-40" />
      </div>
      <Skeleton className="h-9 w-full max-w-96" />
      <StatTileGroup label={t("tilesLabel")}>
        {(["lastSuccess", "rows", "interval", "nextSync"] as const).map(
          (tile) => (
            <StatTile key={tile} label={t(`tiles.${tile}`)} value="–" />
          ),
        )}
      </StatTileGroup>
      <Skeleton className="h-40 w-full" />
    </Page>
  );
}
