import { Page } from "@netrics/ui/components/page";
import { PageHeader } from "@netrics/ui/components/page-header";
import { Skeleton } from "@netrics/ui/components/skeleton";

import { getT } from "@/lib/i18n/server";

/**
 * The theme editor while it loads: the header with Save's place held by a
 * skeleton of its size, then the form's fields as label and control
 * lines, so the editor arrives without a jump (spec "Whole-page states").
 * The page says it is busy; the skeleton is hidden from assistive
 * technology.
 */
export default async function ThemeLoading() {
  const t = await getT("themes");
  return (
    <Page width="full" aria-busy="true">
      <PageHeader
        title={t("title")}
        primaryAction={<Skeleton className="h-10 w-28" />}
      />
      <div className="flex max-w-180 min-w-0 flex-col gap-5 p-1">
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="flex flex-col gap-2">
            <Skeleton className="w-32" />
            <Skeleton className="h-11" />
          </div>
        ))}
      </div>
    </Page>
  );
}
