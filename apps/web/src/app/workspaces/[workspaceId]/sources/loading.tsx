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
      <PageHeader title={items("sources")} description={t("description")} />
      <ConnectedListSkeleton />
    </Page>
  );
}
