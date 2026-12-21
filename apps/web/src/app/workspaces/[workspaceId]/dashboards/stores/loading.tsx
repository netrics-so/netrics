import { Page } from "@netrics/ui/components/page";
import { Skeleton } from "@netrics/ui/components/skeleton";
import { Spinner } from "@netrics/ui/components/spinner";

import { getT } from "@/lib/i18n/server";

/**
 * The App Portfolio's pages while they arrive: its install wizard and an
 * installed App Portfolio (`?install=`) and an update
 * (`updates/[requestId]`) alike. A neutral frame (a header's shape and a
 * form column; no tabs or stepper, which only some of them have), so
 * none borrows the Dashboards list's
 * skeleton. It sits beside `[dashboardId]`, not above it: TV mode and the
 * Studio keep their own boundaries. A tab change keeps the shown page
 * (RouteTabs' transition), so this shows on arrival only.
 */
export default async function AppPortfolioLoading() {
  const t = await getT("common");
  return (
    <Page width="full" aria-busy="true">
      <div className="flex min-w-0 flex-col gap-3">
        <Skeleton className="h-3 w-24" />
        <div className="flex items-center gap-3">
          <Skeleton className="h-7 w-full max-w-80" />
          <Spinner label={t("loading")} />
        </div>
      </div>
      <div className="flex max-w-180 min-w-0 flex-col gap-4">
        <Skeleton className="h-5 w-1/2" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-2/3" />
      </div>
    </Page>
  );
}
