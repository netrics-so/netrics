import { Skeleton } from "@netrics/ui/components/skeleton";
import { Spinner } from "@netrics/ui/components/spinner";

/**
 * A neutral page header while a page arrives: the breadcrumb's and the
 * title's shape with a spinner, and no heading that the page would then
 * rename, no action that cannot act. The App Portfolio's pages and the
 * Developer Portfolio's products page load with it.
 */
export function HeaderSkeleton({ loadingLabel }: { loadingLabel: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <Skeleton className="h-3 w-24" />
      <div className="flex items-center gap-3">
        <Skeleton className="h-7 w-full max-w-80" />
        <Spinner label={loadingLabel} />
      </div>
    </div>
  );
}
