import { Button } from "@netrics/ui/components/button";
import { Page } from "@netrics/ui/components/page";
import { PageHeader } from "@netrics/ui/components/page-header";

import { DataListsSkeleton } from "@/components/data/data-lists";
import { getT } from "@/lib/i18n/server";

/**
 * Data & measures while it loads: the page frame with its header, then
 * the tabs, toolbar and table in their loading form (spec "Whole-page
 * states"). A tab, search or editor changes keep the page shown instead.
 */
export default async function LoadingData() {
  const [t, list] = await Promise.all([getT("data"), getT("data.list")]);
  return (
    <Page width="full">
      {/* New in its place, so the header does not move when the page
          arrives. */}
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        primaryAction={
          <Button icon="plus" disabled>
            {list("new")}
          </Button>
        }
      />
      <DataListsSkeleton />
    </Page>
  );
}
