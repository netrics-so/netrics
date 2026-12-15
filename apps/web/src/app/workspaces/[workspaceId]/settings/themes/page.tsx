import type { Metadata } from "next";

import { can } from "@netrics/domain";
import { Page } from "@netrics/ui/components/page";

import { listThemes } from "@/lib/api";
import { workspacePath } from "@/lib/app-nav";
import { getLocale, getT } from "@/lib/i18n/server";
import { requireRouteAccess } from "@/lib/route-access";
import { builtinThemeName } from "@/lib/theme-name";

import { themeCards } from "./theme-rows";
import { ThemesGrid } from "./themes-grid";

export const dynamic = "force-dynamic";

interface ThemesPageProps {
  params: Promise<{ workspaceId: string }>;
}

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("themes");
  return { title: t("metaTitle") };
}

/**
 * The Themes page (#216; spec "Themes", the card grid page). Its URL stays
 * under settings, but it is a Build page: no way back to Settings. The
 * workspace's own themes and the built-ins as cards (ThemesGrid); a role
 * that may not view dashboards gets the no-access state, one that may not
 * change them every change disabled with the reason.
 */
export default async function ThemesPage({ params }: ThemesPageProps) {
  const { workspaceId } = await params;
  const access = await requireRouteAccess(
    workspaceId,
    "dashboards:view",
    workspacePath(workspaceId),
  );
  if (!access.allowed) return access.noAccess;
  const { forwarded, membership } = access;
  const [{ builtins, themes }, locale, viewerHint, t] = await Promise.all([
    listThemes(forwarded, workspaceId),
    getLocale(),
    getT("workspace.viewerHint"),
    getT("themes.editor"),
  ]);
  const { custom, builtin } = themeCards(themes, builtins, {
    locale,
    builtinName: (key) => builtinThemeName(key, locale),
  });
  const role = membership.role;
  const readOnlyReason = can(role, "dashboards:update")
    ? null
    : role === "viewer"
      ? viewerHint("text")
      : t("readOnly");

  return (
    <Page width="full">
      <ThemesGrid
        workspaceId={workspaceId}
        custom={custom}
        builtin={builtin}
        readOnlyReason={readOnlyReason}
      />
    </Page>
  );
}
