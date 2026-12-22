import { Button } from "@netrics/ui/components/button";
import { Page } from "@netrics/ui/components/page";
import { PageHeader } from "@netrics/ui/components/page-header";

import { getT } from "@/lib/i18n/server";

import { TeamMembersSkeleton } from "./members-table";

/**
 * The Team page while it loads: the header (Invite member in its place,
 * so nothing moves when the page arrives) and the members table's
 * skeleton rows.
 */
export default async function TeamLoading() {
  const t = await getT("workspace.team");
  return (
    <Page width="full">
      <PageHeader
        title={t("title")}
        primaryAction={
          <Button icon="plus" disabled>
            {t("invite")}
          </Button>
        }
      />
      <TeamMembersSkeleton />
    </Page>
  );
}
