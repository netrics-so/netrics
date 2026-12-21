import { TemplatePageSkeleton } from "@/components/build/template-page-skeleton";
import { getT } from "@/lib/i18n/server";

/**
 * The App Portfolio's pages while they arrive: its install wizard, an
 * installed App Portfolio (`?install=`) and an update
 * (`updates/[requestId]`) alike. A tab change keeps the shown page
 * (RouteTabs' transition), so this shows on arrival only.
 */
export default async function AppPortfolioLoading() {
  const t = await getT("common");
  return <TemplatePageSkeleton loadingLabel={t("loading")} />;
}
