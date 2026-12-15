import { Button } from "@netrics/ui/components/button";
import { Page } from "@netrics/ui/components/page";
import { PageHeader } from "@netrics/ui/components/page-header";

import { getT } from "@/lib/i18n/server";

import { GoalsListSkeleton } from "./goals-table";

/**
 * The Goals page while it loads: the page frame with its header, then the
 * tiles, toolbar and table in their loading form, the page's own shape.
 * Filter and search change on the client, so this shows on arrival only.
 */
export default async function GoalsLoading() {
  const [t, page] = await Promise.all([getT("goals.list"), getT("goals")]);
  return (
    <Page width="full">
      {/* New goal in its place, so the header does not move when the page
          arrives (enabled or with its reason then). */}
      <PageHeader
        title={page("title")}
        description={t("loading")}
        primaryAction={
          <Button icon="plus" disabled>
            {t("newGoal")}
          </Button>
        }
      />
      <GoalsListSkeleton />
    </Page>
  );
}
