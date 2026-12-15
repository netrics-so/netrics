import { Button } from "@netrics/ui/components/button";
import { Page } from "@netrics/ui/components/page";
import { PageHeader } from "@netrics/ui/components/page-header";

import { getT } from "@/lib/i18n/server";

import { ScreensTableSkeleton } from "./screens-table";

/**
 * The Screens list while it loads: its header with Pair screen in its
 * place (so nothing moves when the page arrives; enabled or with its
 * reason then), the tiles, toolbar and table in their loading form (spec
 * "Whole-page states"). Filter and search change on the client, so this
 * shows on arrival only.
 */
export default async function ScreensLoading() {
  const t = await getT("screens");
  return (
    <Page width="full">
      <PageHeader
        title={t("title")}
        primaryAction={
          <Button icon="plus" disabled>
            {t("pairScreen")}
          </Button>
        }
      />
      <ScreensTableSkeleton />
    </Page>
  );
}
