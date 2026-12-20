import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";

import { can } from "@netrics/domain";

import { getTheme } from "@/lib/api";
import { themesHref } from "@/lib/build-links";
import { getLocale, getT } from "@/lib/i18n/server";
import { SPLIT_COOKIE } from "@/lib/preference-cookies";
import { parseSplit } from "@/lib/preferences";
import { requireRouteAccess } from "@/lib/route-access";
import { requireSession } from "@/lib/session";
import { builtinThemeName } from "@/lib/theme-name";

import { ThemeEditor } from "./theme-editor";

export const dynamic = "force-dynamic";

interface ThemePageProps {
  params: Promise<{ workspaceId: string; themeId: string }>;
}

/**
 * The theme, read once per request for the metadata and the page (React
 * cache, keyed by the ids); null when there is none.
 */
const loadTheme = cache(async (workspaceId: string, themeId: string) => {
  const { forwarded } = await requireSession();
  return getTheme(forwarded, workspaceId, themeId);
});

export async function generateMetadata({
  params,
}: ThemePageProps): Promise<Metadata> {
  const { workspaceId, themeId } = await params;
  const [themes, editor, result] = await Promise.all([
    getT("themes"),
    getT("themes.editor"),
    // A theme the member may not read: the page says why; the title is
    // the list's.
    loadTheme(workspaceId, themeId).catch(() => null),
  ]);
  return {
    title: result
      ? editor("metaTitle", { name: result.theme.name })
      : themes("metaTitle"),
  };
}

/**
 * A workspace theme's editor (#216; spec "Themes", Editor): ThemeEditor
 * with the theme, its base's name, the divider's place from the split
 * cookie, and why the role may not change it. A role that may not view
 * dashboards gets the no-access state; a theme that is not there (deleted,
 * an id typed by hand) the not-found state.
 */
export default async function ThemePage({ params }: ThemePageProps) {
  const { workspaceId, themeId } = await params;
  const access = await requireRouteAccess(
    workspaceId,
    "dashboards:view",
    themesHref(workspaceId),
  );
  if (!access.allowed) return access.noAccess;
  const result = await loadTheme(workspaceId, themeId);
  if (!result) notFound();
  const { theme } = result;
  const [locale, viewerHint, t, store] = await Promise.all([
    getLocale(),
    getT("workspace.viewerHint"),
    getT("themes.editor"),
    cookies(),
  ]);
  const role = access.membership.role;
  const readOnlyReason = can(role, "dashboards:update")
    ? null
    : role === "viewer"
      ? viewerHint("text")
      : t("readOnly");

  return (
    <ThemeEditor
      workspaceId={workspaceId}
      theme={theme}
      baseName={builtinThemeName(theme.base, locale)}
      readOnlyReason={readOnlyReason}
      initialSplit={parseSplit(store.get(SPLIT_COOKIE)?.value).theme}
    />
  );
}
