"use client";

import { useRouter } from "next/navigation";
import { useCallback, useMemo, useRef, useSyncExternalStore } from "react";

import type { Locale } from "@netrics/domain";
import { BREAKPOINTS } from "@netrics/ui/lib/breakpoints";

import { useRouteRefresh } from "@/components/page/use-route-refresh";
import { workspaceAreas, type NavPermissions } from "@/lib/app-nav";
import { builtInCommands, type BuiltInActions } from "@/lib/commands/built-in";
import { namedCommands } from "@/lib/commands/named";
import { useNamedThings } from "@/lib/commands/use-named-things";
import { useLocale, useT } from "@/lib/i18n/client";
import { confirmLeave } from "@/lib/leave-check";
import { useNotify } from "@/lib/notify/notify-provider";
import type { ProjectList } from "@/lib/project-scope";
import { useSignOut } from "@/lib/use-sign-out";

import { CommandPalette, useBuiltInLabels } from "./command-palette";
import { saveLanguage } from "./language-setting";
import { useNewWorkspaceFlyout } from "./new-workspace-flyout";
import { usePalette } from "./palette";
import { applyTheme, useShownTheme } from "./theme-setting";
import type { ProjectSwitch } from "./use-project-switch";
import { useShortcutLabel } from "./use-shortcut-label";

/*
 * The shell's palette (command-palette.tsx is the view): the built-in
 * pages and actions under the member's permissions, and the named
 * things, read again each time the palette opens.
 */

/**
 * Goes to `href` in the app. Leaving the page asks first where unsaved
 * changes would be lost (lib/leave-check: the same question as for a
 * link), and stays on "Stay". A link into the page already shown with a
 * hash (create dashboard, invite) sets the hash, so the page hears it
 * (hashchange) and opens what it names.
 */
function useNavigate(): (href: string) => Promise<void> {
  const router = useRouter();
  const { opener } = usePalette();
  return async (href) => {
    const url = new URL(href, window.location.href);
    const here = window.location;
    const samePage =
      url.pathname === here.pathname && url.search === here.search;
    if (samePage && url.hash) {
      if (here.hash === url.hash) {
        // Asked again: clear it first, or nothing would change.
        // eslint-disable-next-line netrics/no-raw-history-write -- it writes history.state back whole, so the Back guard's marks stay
        history.replaceState(history.state, "", url.pathname + url.search);
      }
      here.hash = url.hash;
      return;
    }
    // On "Stay" the focus goes back to the palette's trigger (the
    // palette's own field is gone by then).
    if (!samePage && !(await confirmLeave({ returnFocusTo: opener.current })))
      return;
    router.push(href);
  };
}

type Named = { id: string; name: string };

export interface ShellPaletteProps {
  workspaceId: string;
  workspaces: readonly Named[];
  /** null: not read (the palette offers no project then). */
  projects: ProjectList<Named>;
  activeProjectId: string | null;
  /** The active project's switch: AppShell's one instance. */
  projectSwitch: ProjectSwitch;
  /** The stored language; null is Auto. */
  language: Locale | null;
  permissions: NavPermissions;
  /** The menu's state; null where it cannot be toggled (the Studio). */
  menu: "full" | "minimized" | null;
  toggleMenu(): void;
}

/** Whether the screen is phone-sized now, kept current (no menu to toggle). */
function usePhoneSize(): boolean {
  return useSyncExternalStore(
    (changed) => {
      const query = window.matchMedia(`(min-width: ${BREAKPOINTS.phone}px)`);
      query.addEventListener("change", changed);
      return () => query.removeEventListener("change", changed);
    },
    () => !window.matchMedia(`(min-width: ${BREAKPOINTS.phone}px)`).matches,
    () => false,
  );
}

/** The shell's palette: its pages, actions and named things. */
export function ShellPalette({
  workspaceId,
  workspaces,
  projects,
  activeProjectId,
  projectSwitch,
  language,
  permissions,
  menu,
  toggleMenu,
}: ShellPaletteProps) {
  const t = useT("shell");
  const roles = useT("common.roles");
  const refreshRoute = useRouteRefresh();
  const notify = useNotify();
  const { open } = usePalette();
  const { signOut } = useSignOut();
  const locale = useLocale();
  const theme = useShownTheme();
  const menuShortcut = useShortcutLabel("B");
  const navigate = useNavigate();
  const labels = useBuiltInLabels();
  const newWorkspace = useNewWorkspaceFlyout();

  // The named things: read again on every opening, the previous lists
  // shown meanwhile (use-named-things.ts).
  const named = useNamedThings(open, workspaceId, permissions.viewDevices);

  // Phones have the menu as a drawer: nothing to minimize. Followed
  // while the palette is open (a rotated tablet), read once per change.
  const phone = usePhoneSize();

  // What the commands do, read at the moment they run: the commands
  // below are built again only when what they show changes.
  const live = useRef({
    navigate,
    newWorkspace,
    refreshRoute,
    locale,
    notify,
    t,
    toggleMenu,
    signOut,
    projectSwitch,
  });
  live.current = {
    navigate,
    newWorkspace,
    refreshRoute,
    locale,
    notify,
    t,
    toggleMenu,
    signOut,
    projectSwitch,
  };
  const actions = useMemo<BuiltInActions>(
    () => ({
      navigate: (href) => live.current.navigate(href),
      newWorkspace: () => live.current.newWorkspace.open(),
      setTheme: applyTheme,
      async setLanguage(next) {
        const { refreshRoute, locale, notify, t } = live.current;
        // The same saving and error text as the account menu's setting.
        const failure = await saveLanguage(next, () => refreshRoute(), locale);
        if (failure !== null) {
          notify({
            kind: "error",
            title: t("palette.languageFailed"),
            detail: failure,
          });
        }
      },
      toggleMenu: () => live.current.toggleMenu(),
      async signOut() {
        const { signOut, notify, t } = live.current;
        // "stayed": the page asked and the user stayed; nothing to say.
        if ((await signOut()) === "failed") {
          notify({
            kind: "error",
            title: t("palette.signOutFailed"),
            detail: t("palette.tryAgain"),
          });
        }
      },
    }),
    [],
  );
  const switchProject = useCallback(async (projectId: string, name: string) => {
    const { projectSwitch, notify, t } = live.current;
    // The switcher's own path: stored first, one switch at a time.
    const outcome = await projectSwitch.choose(projectId);
    // Another switch is still running: it reports itself.
    if (outcome === "busy") return;
    notify(
      outcome === "switched"
        ? {
            kind: "success",
            title: t("palette.projectSwitched", { project: name }),
          }
        : {
            kind: "error",
            title: t("projectNotSwitched", { project: name }),
            detail:
              outcome === "archived"
                ? t("projectArchived")
                : t("palette.tryAgain"),
          },
    );
  }, []);

  const commands = useMemo(
    () => [
      ...builtInCommands({
        workspaceId,
        areas: workspaceAreas(workspaceId, permissions),
        permissions,
        theme,
        language,
        menu: phone ? null : menu,
        ...(menuShortcut ? { menuShortcut } : {}),
        labels,
        actions,
      }),
      ...namedCommands({
        workspaceId,
        things: named.things,
        projects,
        activeProjectId,
        workspaces,
        labels: {
          allProjects: t("allProjects"),
          activeProject: t("palette.activeProject"),
          online: t("palette.online"),
          offline: t("palette.offline"),
          role: (role) => roles(role),
        },
        actions: {
          navigate: (href) => live.current.navigate(href),
          switchProject,
        },
      }),
    ],
    [
      workspaceId,
      permissions,
      theme,
      language,
      phone,
      menu,
      menuShortcut,
      labels,
      actions,
      named.things,
      projects,
      activeProjectId,
      workspaces,
      t,
      roles,
      switchProject,
    ],
  );

  return (
    <CommandPalette
      commands={commands}
      loading={named.loading}
      failed={named.failed}
    />
  );
}
