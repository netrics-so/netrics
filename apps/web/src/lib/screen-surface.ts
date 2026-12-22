/**
 * Which screen surface an address is, the one rule the boundary pages
 * share (app/not-found.tsx through NotFoundByPath, TV mode's and the
 * Studio's `[dashboardId]/error.tsx`):
 *
 * - `tv`: TV mode, `/workspaces/<id>/dashboards/<id>/tv` (and below it);
 * - `studio`: the Studio, `/workspaces/<id>/dashboards/<id>/studio`;
 * - `kiosk`: anything under `/kiosk/` (the kiosk page itself never fails
 *   to be found);
 * - `unknown`: no address could be read; callers treat it as a wall
 *   (fail towards no chrome);
 * - null: any other page.
 *
 * A wall screen (TV mode, a kiosk) shows no admin chrome, no link and no
 * button that leaves, whatever fails. The Studio is an editing tool: its
 * not-found is bare too (stage 3's rule), but its error keeps a way back.
 */
export type ScreenSurface = "tv" | "studio" | "kiosk" | "unknown";

export function screenSurface(
  pathname: string | null | undefined,
): ScreenSurface | null {
  if (!pathname) return "unknown";
  const path = pathname.replace(/\/+$/, "");
  const dashboard =
    /^\/workspaces\/[^/]+\/dashboards\/[^/]+\/(tv|studio)(\/.*)?$/.exec(path);
  if (dashboard) return dashboard[1] as "tv" | "studio";
  if (/^\/kiosk\/.+/.test(path)) return "kiosk";
  return null;
}

/** A wall screen's address, or one that could not be read. */
export function isWallScreen(pathname: string | null | undefined): boolean {
  const surface = screenSurface(pathname);
  return surface === "tv" || surface === "kiosk" || surface === "unknown";
}
