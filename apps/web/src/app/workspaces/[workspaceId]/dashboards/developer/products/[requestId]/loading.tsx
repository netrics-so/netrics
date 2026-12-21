import { Button } from "@netrics/ui/components/button";
import { Page } from "@netrics/ui/components/page";
import { PageHeader } from "@netrics/ui/components/page-header";

import { getT } from "@/lib/i18n/server";

import { ProductsSkeleton } from "./products-table";

/**
 * The products page while it loads: its header with Add product in its
 * place (enabled once the page arrives) and the table's skeleton rows,
 * so it does not show the Dashboards list's skeleton above it.
 */
export default async function DeveloperProductsLoading() {
  const t = await getT("developerProducts");
  return (
    <Page width="full">
      <PageHeader
        title={t("title")}
        primaryAction={
          <Button icon="plus" disabled>
            {t("add")}
          </Button>
        }
      />
      <ProductsSkeleton />
    </Page>
  );
}
