import { Skeleton } from "@netrics/ui/components/skeleton";
import { Spinner } from "@netrics/ui/components/spinner";

import { getT } from "@/lib/i18n/server";

/**
 * Add source while it arrives from another page (spec "Whole-page
 * states"): the wizard's header, Stepper and a grid of cards in their
 * shapes, so nothing jumps when it shows. Its steps change in place
 * (ShallowLink), so this shows on arrival only.
 */
export default async function AddSourceLoading() {
  const t = await getT("sources.addSource");
  return (
    <div aria-busy="true" className="flex min-w-0 flex-col gap-6">
      <div className="flex w-full max-w-180 min-w-0 flex-col gap-3">
        <Skeleton className="h-8 w-24" />
        <div className="flex items-center gap-3">
          <Skeleton className="h-8 w-full max-w-64" />
          <Spinner label={t("title")} />
        </div>
        <Skeleton className="w-full max-w-96" />
        <Skeleton className="mt-2 h-10 w-full" />
      </div>
      <Skeleton className="h-10 w-full" />
      <div className="grid grid-cols-1 gap-3 phone:grid-cols-2 narrow:grid-cols-3 wide:grid-cols-4">
        {Array.from({ length: 8 }, (_, index) => (
          <Skeleton key={index} className="h-24 w-full" />
        ))}
      </div>
    </div>
  );
}
