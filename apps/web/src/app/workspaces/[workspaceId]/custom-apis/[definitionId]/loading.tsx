import { Page } from "@netrics/ui/components/page";
import { Skeleton } from "@netrics/ui/components/skeleton";
import { Spinner } from "@netrics/ui/components/spinner";

import { getT } from "@/lib/i18n/server";

/**
 * A custom API's page while it arrives (spec "Whole-page states"): the
 * header's and the tabs' shapes. A tab change keeps the shown page
 * instead (RouteTabs), so this shows on arrival only.
 */
export default async function DefinitionLoading() {
  const t = await getT("customApi.detail");
  return (
    <Page width="full" aria-busy="true">
      <div className="flex min-w-0 flex-col gap-3">
        <Skeleton className="h-3 w-24" />
        <div className="flex items-center gap-3">
          <Skeleton className="h-7 w-full max-w-80" />
          <Spinner label={t("loading")} />
        </div>
        <Skeleton className="w-40" />
      </div>
      <Skeleton className="h-9 w-full max-w-96" />
      <Skeleton className="h-60 w-full" />
    </Page>
  );
}
