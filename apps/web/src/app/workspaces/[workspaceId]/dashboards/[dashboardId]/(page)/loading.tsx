import { Page } from "@netrics/ui/components/page";
import { PageHeader } from "@netrics/ui/components/page-header";
import { Skeleton } from "@netrics/ui/components/skeleton";

import { getT } from "@/lib/i18n/server";

/**
 * The dashboard page while it loads (spec "Dashboard", States): its header
 * with "Loading dashboard…" as the page's one <h1> (the name is not known
 * yet) between skeletons of the breadcrumb and the line under it, then the
 * view switch's and a 16:9 skeleton of the surface, shaped like the page
 * so nothing jumps when it arrives. In the route group `(page)`, so it is
 * this page's alone: TV mode and the Studio have their own (`tv/`, `studio/`).
 */
export default async function DashboardLoading() {
  const t = await getT("dashboard");
  return (
    <Page width="full" aria-busy="true">
      <PageHeader
        breadcrumb={<Skeleton className="w-24" />}
        title={t("loading")}
        description={<Skeleton className="mt-1 w-40" />}
      />
      <Skeleton className="h-10 w-56 rounded-control" />
      <Skeleton className="aspect-video h-auto rounded-card" />
    </Page>
  );
}
