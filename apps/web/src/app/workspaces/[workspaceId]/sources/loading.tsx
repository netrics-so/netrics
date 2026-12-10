import { Button } from "@netrics/ui/components/button";
import { Page } from "@netrics/ui/components/page";
import { PageHeader } from "@netrics/ui/components/page-header";

import { getT } from "@/lib/i18n/server";

import { ConnectedListSkeleton } from "./sources-table";

/**
 * The Connected list while it loads: the page frame with its header,
 * then the tiles, toolbar and table in their loading form, the page's own
 * shape (spec "Whole-page states"). Filter and search change on the
 * client, so this shows on arrival only.
 */
export default async function SourcesLoading() {
  const [t, items] = await Promise.all([
    getT("sources.connectedList"),
    getT("shell.items"),
  ]);
  return (
    <Page width="full">
      {/* Add source in its place, so the header does not move when the
          page arrives (enabled or with its reason then). */}
      <PageHeader
        title={items("sources")}
        description={t("description")}
        primaryAction={
          <Button icon="plus" disabled>
            {t("addSource")}
          </Button>
        }
      />
      <ConnectedListSkeleton />
    </Page>
  );
}
