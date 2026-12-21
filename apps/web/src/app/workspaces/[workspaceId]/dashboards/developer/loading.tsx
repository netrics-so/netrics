import { TemplatePageSkeleton } from "@/components/build/template-page-skeleton";
import { getT } from "@/lib/i18n/server";

/**
 * The Developer Portfolio's pages while they arrive: its install wizard
 * and an update (`updates/[requestId]`). The products page has a
 * boundary of its own, with its table's skeleton.
 */
export default async function DeveloperPortfolioLoading() {
  const t = await getT("common");
  return <TemplatePageSkeleton loadingLabel={t("loading")} />;
}
