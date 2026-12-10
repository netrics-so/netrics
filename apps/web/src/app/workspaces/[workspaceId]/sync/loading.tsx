import { Page } from "@netrics/ui/components/page";
import { PageHeader } from "@netrics/ui/components/page-header";

import { getT } from "@/lib/i18n/server";

import { SyncHealthSkeleton } from "./sync-runs-table";

/**
 * Sync health while it loads: the page frame with its header, then the
 * tiles, toolbar and table in their loading form, the page's own shape
 * (spec "Whole-page states": loading is the page's skeleton, not a state
 * of its own). A change of filter or page keeps the shown page instead
 * (useUrlState's transition); this shows on arrival only.
 */
export default async function SyncHealthLoading() {
  const [t, items] = await Promise.all([
    getT("sources.syncHealth"),
    getT("shell.items"),
  ]);
  return (
    <Page width="full">
      <PageHeader title={items("syncHealth")} description={t("description")} />
      <SyncHealthSkeleton />
    </Page>
  );
}
