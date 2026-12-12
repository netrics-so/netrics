import { Page } from "@netrics/ui/components/page";
import { Skeleton } from "@netrics/ui/components/skeleton";
import { Spinner } from "@netrics/ui/components/spinner";

import { getT } from "@/lib/i18n/server";

/**
 * The builder for a new custom API while it arrives: its title's and
 * form's shapes, not the list's (custom-apis/loading.tsx).
 */
export default async function NewCustomApiLoading() {
  const t = await getT("customApi.detail");
  return (
    <Page width="full" aria-busy="true">
      <div className="flex items-center gap-3">
        <Skeleton className="h-7 w-full max-w-80" />
        <Spinner label={t("loading")} />
      </div>
      <Skeleton className="h-60 w-full" />
    </Page>
  );
}
