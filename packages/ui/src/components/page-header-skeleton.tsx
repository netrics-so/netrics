import type { NativeAttributes } from "#lib/native";

import { Skeleton } from "./skeleton";
import { Spinner } from "./spinner";

export type PageHeaderSkeletonProps = {
  /** The spinner's words, announced while the page arrives ("Loading"). */
  loadingLabel: string;
} & NativeAttributes;

/**
 * A neutral PageHeader while a page arrives (a `loading.tsx`): the
 * breadcrumb's and the title's shapes with a spinner, and no heading
 * the page would then rename, no action that cannot act. Native
 * attributes reach its root. A server component.
 */
export function PageHeaderSkeleton({
  loadingLabel,
  ...native
}: PageHeaderSkeletonProps) {
  return (
    <div
      {...native}
      data-slot="page-header-skeleton"
      className="flex min-w-0 flex-col gap-3"
    >
      <Skeleton className="h-3 w-24" />
      <div className="flex items-center gap-3">
        <Skeleton className="h-7 w-full max-w-80" />
        <Spinner label={loadingLabel} />
      </div>
    </div>
  );
}
