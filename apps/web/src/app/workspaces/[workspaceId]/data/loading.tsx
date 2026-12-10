import { Page } from "@netrics/ui/components/page";
import { PageHeader } from "@netrics/ui/components/page-header";
import { Skeleton } from "@netrics/ui/components/skeleton";

import { DataListsSkeleton } from "@/components/data/data-lists";
import { getT } from "@/lib/i18n/server";

/**
 * Data & measures while it loads: the page frame with its header, then
 * the tabs, toolbar and table in their loading form (spec "Whole-page
 * states"). A tab, search or editor changes keep the page shown instead.
 */
export default async function LoadingData() {
  const t = await getT("data");
  return (
    <Page width="full">
      {/* New's place held by a skeleton of its size (not a disabled
          button that would say nothing), so the header does not move. */}
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        primaryAction={<Skeleton className="h-10 w-24" />}
      />
      <DataListsSkeleton />
    </Page>
  );
}
