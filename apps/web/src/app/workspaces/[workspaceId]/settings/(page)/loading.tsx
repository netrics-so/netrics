import { Card } from "@netrics/ui/components/card";
import { Page } from "@netrics/ui/components/page";
import { PageHeader } from "@netrics/ui/components/page-header";
import { Skeleton } from "@netrics/ui/components/skeleton";
import { Spinner } from "@netrics/ui/components/spinner";

import { getT } from "@/lib/i18n/server";

/**
 * Settings while they load: the header and the two cards' shapes in the
 * 720 px column, with a spinner that says what loads. No Save in the
 * header: a role that may not change the settings gets none.
 */
export default async function SettingsLoading() {
  const t = await getT("workspaceSettings");
  return (
    <Page>
      <PageHeader title={t("title")} />
      {/* Page caps its children at its own width; the column is narrower. */}
      <div className="min-w-0">
        <div className="flex max-w-180 min-w-0 flex-col gap-6" aria-busy="true">
          <Spinner label={t("loading")} />
          {[3, 1].map((rows, card) => (
            <Card key={card}>
              <div className="flex min-w-0 flex-col gap-5">
                <Skeleton className="h-4 w-32" />
                {Array.from({ length: rows }, (_, row) => (
                  <div key={row} className="flex min-w-0 flex-col gap-1.5">
                    <Skeleton className="w-24" />
                    <Skeleton className="h-11" />
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      </div>
    </Page>
  );
}
