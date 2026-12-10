import { Page } from "@netrics/ui/components/page";
import { PageHeader } from "@netrics/ui/components/page-header";

import { getT } from "@/lib/i18n/server";

import { SyncRunsSkeleton } from "./sync-runs-table";

/**
 * Sync health while it loads: the page frame with its header and the
 * runs table's own skeleton rows (spec "Whole-page states": loading is
 * the page's skeleton, not a state of its own).
 */
export default async function SyncHealthLoading() {
  const [t, items] = await Promise.all([
    getT("sources.syncHealth"),
    getT("shell.items"),
  ]);
  return (
    <Page width="full">
      <PageHeader title={items("syncHealth")} description={t("description")} />
      <SyncRunsSkeleton />
    </Page>
  );
}
