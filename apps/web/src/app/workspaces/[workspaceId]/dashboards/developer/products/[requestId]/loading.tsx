import { Page } from "@netrics/ui/components/page";
import { PageHeaderSkeleton } from "@netrics/ui/components/page-header-skeleton";

import { getT } from "@/lib/i18n/server";

import { ProductsSkeleton } from "./products-table";

/**
 * The products page while it arrives: the neutral header the App
 * Portfolio's pages load with, then the table's skeleton rows. It sits
 * beside `[dashboardId]`, not above it, so TV mode and the Studio keep
 * their own boundaries; without it the page would borrow the Dashboards
 * list's skeleton.
 */
export default async function DeveloperProductsLoading() {
  const t = await getT("common");
  return (
    <Page width="full" aria-busy="true">
      <PageHeaderSkeleton loadingLabel={t("loading")} />
      <ProductsSkeleton />
    </Page>
  );
}
