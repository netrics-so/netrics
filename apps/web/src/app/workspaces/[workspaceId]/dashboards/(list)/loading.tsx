import { Button } from "@netrics/ui/components/button";
import { Page } from "@netrics/ui/components/page";
import { PageHeader } from "@netrics/ui/components/page-header";

import { getT } from "@/lib/i18n/server";

import { DashboardsGridSkeleton } from "../dashboards-grid";

/**
 * The Dashboards list while it loads: its header with New dashboard in
 * its place (so nothing moves when the page arrives; enabled or with its
 * reason then), the tiles and toolbar in their loading form and skeleton
 * cards in the same grid (spec "Whole-page states"). Filter, search and
 * order change on the client, so this shows on arrival only.
 */
export default async function DashboardsLoading() {
  const t = await getT("dashboardsPage");
  return (
    <Page width="full">
      <PageHeader
        title={t("list")}
        primaryAction={
          <Button icon="plus" disabled>
            {t("newDashboard")}
          </Button>
        }
      />
      <DashboardsGridSkeleton />
    </Page>
  );
}
