/**
 * Which screen surface an address is: the one rule for "wall screen" in
 * the web app. The boundary pages (app/not-found.tsx through
 * NotFoundByPath, TV mode's `[dashboardId]/tv/error.tsx`),
 * the shell's variant (lib/app-nav.ts `shellVariant`), the notices
 * outside the shell and the deploy watcher all decide by it, and
 * app-boundaries.test.ts walks the folders of SCREEN_SURFACE_FOLDERS.
 *
 * - `tv`: TV mode, `/workspaces/<id>/dashboards/<id>/tv` (and below it);
 * - `studio`: the Studio, `/workspaces/<id>/dashboards/<id>/studio`;
 * - `kiosk`: the browser kiosk, `/kiosk` and anything under it;
 * - `unknown`: no address could be read; callers treat it as a wall
 *   (fail towards no chrome);
 * - null: any other page.
 *
 * A wall screen (TV mode, a kiosk) shows no admin chrome, no notice, no
 * link and no button that leaves, whatever fails. The Studio is an
 * editing tool inside the shell: the app's not-found answers its address
 * bare (a workspace it cannot open, stage 3's rule), an unknown dashboard
 * gets the Studio's own page states (`studio/not-found.tsx`, stage 5), its
 * error keeps a way back and the shell's notices draw there (a save's
 * result belongs to the person editing).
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
  if (/^\/kiosk(\/.*)?$/.test(path)) return "kiosk";
  return null;
}

/** A wall screen's address, or one that could not be read. */
export function isWallScreen(pathname: string | null | undefined): boolean {
  const surface = screenSurface(pathname);
  return surface === "tv" || surface === "kiosk" || surface === "unknown";
}

/**
 * The app folders (under `apps/web/src/app/`) that serve each surface,
 * for the guard that walks them (app-boundaries.test.ts). A test there
 * fails when a page folder beside them is not named here, and when an
 * address of one of them is not the surface screenSurface says.
 */
export const SCREEN_SURFACE_FOLDERS = {
  tv: "workspaces/[workspaceId]/dashboards/[dashboardId]/tv",
  studio: "workspaces/[workspaceId]/dashboards/[dashboardId]/studio",
  kiosk: "(screen)/kiosk",
} as const satisfies Record<Exclude<ScreenSurface, "unknown">, string>;
