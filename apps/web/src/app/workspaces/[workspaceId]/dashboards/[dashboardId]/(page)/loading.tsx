import { Page } from "@netrics/ui/components/page";
import { Skeleton } from "@netrics/ui/components/skeleton";
import { Spinner } from "@netrics/ui/components/spinner";

import { getT } from "@/lib/i18n/server";

/**
 * The dashboard page while it loads (spec "Dashboard", States): the
 * header's skeleton (breadcrumb, name, chips) above a 16:9 skeleton of the
 * surface, shaped like the page so nothing jumps when it arrives. In the
 * route group `(page)`: TV mode and the Studio do not get it.
 */
export default async function DashboardLoading() {
  const t = await getT("dashboard");
  return (
    <Page width="full" aria-busy="true">
      <div className="flex flex-col gap-2.5">
        <Skeleton className="w-24" />
        <Skeleton className="h-8 w-full max-w-80" />
        <div className="flex items-center gap-3">
          <Skeleton className="h-5 w-28" />
          <Spinner label={t("loading")} />
        </div>
      </div>
      <Skeleton className="h-10 w-56 rounded-control" />
      <Skeleton className="aspect-video h-auto rounded-card" />
    </Page>
  );
}
