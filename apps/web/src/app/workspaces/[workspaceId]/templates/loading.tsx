import { Page } from "@netrics/ui/components/page";
import { PageHeader } from "@netrics/ui/components/page-header";

import { getT } from "@/lib/i18n/server";

import { InstallsTableSkeleton } from "./installs-table";
import { TemplateCardsSkeleton } from "./template-cards";

/**
 * The Templates index while it loads: its header, then both sections in
 * their loading form (skeleton cards, skeleton rows), the page's own
 * shape, so nothing moves when it arrives.
 */
export default async function TemplatesLoading() {
  const t = await getT("templatesPage");
  return (
    <Page width="full">
      <PageHeader title={t("title")} description={t("description")} />
      <TemplateCardsSkeleton />
      <InstallsTableSkeleton />
    </Page>
  );
}
