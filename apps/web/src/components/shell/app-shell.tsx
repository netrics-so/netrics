"use client";

import { usePathname } from "next/navigation";
import { useRef, type ReactNode } from "react";

import type { Locale } from "@netrics/domain";
import { PAGE_SCROLL_CONTAINER } from "@netrics/ui/components/page";
import { cn } from "@netrics/ui/lib/cn";

import {
  activeNav,
  shellVariant,
  workspaceAreas,
  type FailingSource,
  type NavPermissions,
} from "@/lib/app-nav";
import { CommandRegistryProvider } from "@/lib/commands/registry";
import { useT } from "@/lib/i18n/client";
import { useShellNotices } from "@/lib/notify/notify-provider";
import type { MenuPreference } from "@/lib/preferences";

import { AccountMenu } from "./account-menu";

import { AreaSwitcher } from "./area-switcher";
import { Bell } from "./bell";
import { BottomNotice } from "./bottom-notice";
import { ShellPalette } from "./command-palette";
import { MenuEdgeToggle } from "./menu-edge-toggle";
import { MobileDrawer } from "./mobile-drawer";
import { NewWorkspaceFlyoutProvider } from "./new-workspace-flyout";
import { NoticeAnnouncer } from "./notice-parts";
import { PaletteProvider } from "./palette";
import { SearchPill } from "./search-pill";
import { ShellContent } from "./shell-frame";
import { SideNav, type MenuPlacement } from "./side-nav";
import { TopBar } from "./top-bar";
import { useContentScroll } from "./use-content-scroll";
import { useMenuShortcut, useMenuState } from "./use-menu-state";
import { ShellProjectSwitch, useProjectSwitch } from "./use-project-switch";
import { WorkspaceSwitcher } from "./workspace-switcher";

export interface AppShellProps {
  workspaceId: string;
  /** The user's workspaces, the current one among them. */
  workspaces: { id: string; name: string }[];
  /** The workspace's projects that are not archived. */
  projects: { id: string; name: string }[];
  /** The user's active project; null is "All projects" (#573). */
  activeProjectId: string | null;
  userName: string;
  /** The user's stored language; null is Auto (the account menu). */
  language: Locale | null;
  permissions: NavPermissions;
  /** Sources needing attention (the bell; Sync health's badge counts them). */
  failing: readonly FailingSource[];
  /** The menu state from MENU_COOKIE, for the first paint. */
  initialMenu: MenuPreference;
  children: ReactNode;
}

const MENU_ID = "shell-menu";

/**
 * Moves the focus to the content (the skip link). Focusable only for that
 * moment: a lasting tabindex would make every click in the page focus the
 * container instead of leaving the focus where the page puts it.
 */
function focusContent(element: HTMLElement | null) {
  if (!element) return;
  element.tabIndex = -1;
  element.addEventListener("blur", () => element.removeAttribute("tabindex"), {
    once: true,
  });
  element.focus();
}

/**
 * The workspace app shell (spec "Shell", ADR 0033): the whole window, no
 * outer margin. A top bar, the left menu of the current area, and the
 * content container with a rounded top-left corner, the only part that
 * scrolls. The menu is full or minimized (logo, edge toggle, Cmd/Ctrl+B;
 * remembered per browser); phones get it as a drawer. The Studio keeps the
 * shell with the menu forced minimized; TV mode has no shell.
 *
 * The slots are filled here: the search pill, the bell and the account
 * menu in the top bar, the workspace switcher at the bottom of the menu
 * (one per placement: the rail and the phone drawer each have their own,
 * sharing the shell's one project switch with the palette).
 *
 * The shell draws the notifications (useNotify, lib/notify; the provider
 * is the root layout's) and holds the command palette and its registry
 * for everything inside it: notices show in the search pill, below 900 px
 * in the bar at the bottom, and are read out by one announcer
 * (useShellNotices: OutsideShellNotices draws nothing meanwhile); pages
 * add palette commands with useRegisterCommands. Without the shell
 * (variant "none") the palette does nothing and OutsideShellNotices
 * draws the notices.
 */
export function AppShell({
  workspaceId,
  workspaces,
  projects,
  activeProjectId,
  userName,
  language,
  permissions,
  failing,
  initialMenu,
  children,
}: AppShellProps) {
  const t = useT("shell");
  const pathname = usePathname() ?? "";
  const variant = shellVariant(pathname);
  const { minimized, toggle } = useMenuState(
    initialMenu,
    variant === "forced-minimized",
  );
  useMenuShortcut(toggle, variant === "full");
  // One project switch for the rail's and the drawer's switchers and the
  // palette: one lock, so two of them cannot switch at once.
  const projectSwitch = useProjectSwitch(workspaceId, activeProjectId);
  // Back and Forward restore the content's position; new pages start at
  // the top (only the content container scrolls, not the window).
  const content = useRef<HTMLElement>(null);
  useContentScroll(content);

  if (variant === "none") {
    return (
      <ShellProjectSwitch value={projectSwitch}>{children}</ShellProjectSwitch>
    );
  }

  const areas = workspaceAreas(workspaceId, permissions);
  const active = activeNav(pathname, workspaceId);
  const area = areas.find((entry) => entry.key === active?.area) ?? areas[0]!;
  const menuLabel = t("menuNav", { area: t(`areas.${area.key}`) });

  const workspaceSlot = (placement: MenuPlacement, onNavigate?: () => void) => (
    <WorkspaceSwitcher
      key={workspaceId}
      workspaces={workspaces}
      currentId={workspaceId}
      projects={projects}
      project={projectSwitch}
      minimized={placement === "rail" && minimized}
      onNewWorkspace={onNavigate}
    />
  );
  const menu = (placement: MenuPlacement, onNavigate?: () => void) => (
    <SideNav
      area={area}
      activeItem={active?.item ?? null}
      pathname={pathname}
      minimized={placement === "rail" && minimized}
      placement={placement}
      attention={failing.length}
      workspaceSlot={workspaceSlot(placement, onNavigate)}
      onNavigate={onNavigate}
    />
  );

  return (
    <CommandRegistryProvider>
      <PaletteProvider>
        <NewWorkspaceFlyoutProvider>
          <div
            data-testid="shell"
            data-menu={minimized ? "minimized" : "full"}
            className={cn(
              "grid h-dvh grid-rows-[auto_minmax(0,1fr)] overflow-hidden bg-background font-sans text-sm text-ink antialiased",
              // The menu's width, read by the top bar's first column, the body's
              // first column and the edge toggle, which all move together.
              minimized ? "[--menu-width:68px]" : "[--menu-width:232px]",
            )}
          >
            {/* The first tab stop: past the top bar and the menu to the
                page, shown only while it has the keyboard focus. */}
            <a
              href="#main"
              data-testid="skip-link"
              onClick={(event) => {
                event.preventDefault();
                focusContent(content.current);
              }}
              className={cn(
                "fixed top-2 left-2 z-(--z-layer) -translate-y-16 rounded-full bg-ink px-4 py-2.5 font-medium text-on-ink no-underline opacity-0",
                "outline-none focus-visible:translate-y-0 focus-visible:opacity-100 focus-visible:focus-ring",
              )}
            >
              {t("skipToContent")}
            </a>
            <TopBar
              minimized={minimized}
              onToggleMenu={variant === "full" ? toggle : undefined}
              menuId={MENU_ID}
              menuButton={
                <MobileDrawer label={menuLabel} pathname={pathname}>
                  {(close) => menu("drawer", close)}
                </MobileDrawer>
              }
              areaSwitcher={<AreaSwitcher areas={areas} active={area.key} />}
              searchSlot={<SearchPill />}
              bellSlot={<Bell failing={failing} workspaceId={workspaceId} />}
              accountSlot={
                <AccountMenu userName={userName} language={language} />
              }
            />
            <div
              className={cn(
                "relative grid min-h-0 grid-cols-[var(--menu-width)_minmax(0,1fr)]",
                "transition-[grid-template-columns] duration-slow ease-standard",
                "max-phone:grid-cols-[minmax(0,1fr)]",
              )}
            >
              <aside
                id={MENU_ID}
                className="flex min-h-0 min-w-0 flex-col overflow-hidden px-3 pt-2 pb-4 max-phone:hidden"
              >
                {menu("rail")}
              </aside>
              <ShellContent
                ref={content}
                // The page padding and the pinned bar's room (Page); none
                // in the Studio, which fills the container.
                className={variant === "full" && PAGE_SCROLL_CONTAINER}
              >
                <ShellProjectSwitch value={projectSwitch}>
                  {children}
                </ShellProjectSwitch>
              </ShellContent>
              {variant === "full" ? (
                <MenuEdgeToggle
                  minimized={minimized}
                  onToggle={toggle}
                  controls={MENU_ID}
                />
              ) : null}
            </div>
            <ShellNoticeViews />
            <ShellPalette
              key={workspaceId}
              workspaceId={workspaceId}
              workspaces={workspaces}
              projects={projects}
              activeProjectId={activeProjectId}
              projectSwitch={projectSwitch}
              language={language}
              permissions={permissions}
              menu={
                variant === "full" ? (minimized ? "minimized" : "full") : null
              }
              toggleMenu={toggle}
            />
          </div>
        </NewWorkspaceFlyoutProvider>
      </PaletteProvider>
    </CommandRegistryProvider>
  );
}

/**
 * The shell's notice views: the bottom bar below 900 px and the announcer
 * (the search pill is in the top bar). Mounted with the shell, they say
 * so (useShellNotices), and OutsideShellNotices draws nothing meanwhile.
 */
function ShellNoticeViews() {
  useShellNotices();
  return (
    <>
      <BottomNotice />
      <NoticeAnnouncer />
    </>
  );
}
