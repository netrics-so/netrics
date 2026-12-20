import { Card } from "@netrics/ui/components/card";
import { CardGrid } from "@netrics/ui/components/card-grid";
import { Page } from "@netrics/ui/components/page";
import { Skeleton } from "@netrics/ui/components/skeleton";
import { Spinner } from "@netrics/ui/components/spinner";

import { getT } from "@/lib/i18n/server";

/**
 * The Overview while it loads, shaped like the page so nothing jumps
 * when it arrives: the header's two lines (the workspace's name is not
 * known here: a loading state gets no params), the three link cards and
 * the recently changed dashboards as skeletons, and a spinner that says
 * what is loading. It sits in the Overview's route group, so it never
 * stands in for another workspace page.
 */
export default async function OverviewLoading() {
  const t = await getT("workspace.home");
  return (
    <Page width="full">
      <div aria-busy="true" className="flex flex-col gap-2">
        <div className="flex items-center gap-3">
          <Skeleton className="h-7 w-56 max-w-full" />
          <Spinner label={t("loading")} />
        </div>
        <Skeleton className="w-72 max-w-full" />
      </div>
      <div
        aria-hidden="true"
        className="grid gap-3 compact:grid-cols-3"
        data-testid="overview-loading"
      >
        {[0, 1, 2].map((card) => (
          <Card key={card}>
            <Skeleton className="w-1/2" />
            <Skeleton className="w-1/3" />
          </Card>
        ))}
      </div>
      <CardGrid label={t("recent.title")} minColumnWidth="small" loading>
        {[]}
      </CardGrid>
    </Page>
  );
}
