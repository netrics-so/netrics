import { Page } from "@netrics/ui/components/page";
import { Skeleton } from "@netrics/ui/components/skeleton";
import { Spinner } from "@netrics/ui/components/spinner";

import { getT } from "@/lib/i18n/server";

import { ProductsSkeleton } from "./products-table";

/**
 * The products page while it arrives: a neutral header (the breadcrumb's
 * and the title's shape, no heading that the page would then rename, no
 * action that cannot act), as the App Portfolio's pages load, then the
 * table's skeleton rows. It sits beside `[dashboardId]`, not above it, so
 * TV mode and the Studio keep their own boundaries; without it the page
 * would borrow the Dashboards list's skeleton.
 */
export default async function DeveloperProductsLoading() {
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
      <ProductsSkeleton />
    </Page>
  );
}
