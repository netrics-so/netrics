import { Card } from "@netrics/ui/components/card";
import { Page } from "@netrics/ui/components/page";
import { PageHeader } from "@netrics/ui/components/page-header";
import { Skeleton } from "@netrics/ui/components/skeleton";
import { Spinner } from "@netrics/ui/components/spinner";

import { getT } from "@/lib/i18n/server";

/**
 * The Account page while it loads, shaped like it: the header (the
 * address as a skeleton line with a spinner that says what is loading)
 * and the five cards with their titles and skeleton lines, in the same
 * 720 px column. Inside the site frame only, never TV mode or a kiosk.
 */
export default async function AccountLoading() {
  const t = await getT("account");
  const language = await getT("account.language");
  const titles = [
    t("profile"),
    language("title"),
    t("password"),
    t("memberships"),
    t("session"),
  ];
  return (
    <Page>
      <PageHeader
        title={t("title")}
        description={
          <div aria-busy="true" className="flex items-center gap-3">
            <Skeleton className="w-56 max-w-full" />
            <Spinner label={t("loading")} />
          </div>
        }
      />
      {/* Page sizes its children; the 720 px column is the one inside. */}
      <div>
        <div
          aria-hidden="true"
          data-testid="account-loading"
          className="flex min-w-0 max-w-180 flex-col gap-6"
        >
          {titles.map((title) => (
            <Card key={title} title={title}>
              <div className="flex flex-col gap-3">
                <Skeleton className="w-1/2" />
                <Skeleton className="w-1/3" />
              </div>
            </Card>
          ))}
        </div>
      </div>
    </Page>
  );
}
