import { Page } from "@netrics/ui/components/page";
import { Skeleton } from "@netrics/ui/components/skeleton";
import { PageHeaderSkeleton } from "@netrics/ui/components/page-header-skeleton";

/**
 * A template's page while it arrives (the App Portfolio's and the
 * Developer Portfolio's install wizards, an installed App Portfolio, an
 * update): a neutral frame, a header's shape and a form column, with no
 * tabs or stepper, which only some of them have. Each portfolio's
 * `loading.tsx` renders it beside `[dashboardId]`, never above it, so
 * none borrows the Dashboards list's skeleton and TV mode and the Studio
 * keep their own boundaries.
 */
export function TemplatePageSkeleton({
  loadingLabel,
}: {
  loadingLabel: string;
}) {
  return (
    <Page width="full" aria-busy="true">
      <PageHeaderSkeleton loadingLabel={loadingLabel} />
      <div className="flex max-w-180 min-w-0 flex-col gap-4">
        <Skeleton className="h-5 w-1/2" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-2/3" />
      </div>
    </Page>
  );
}
