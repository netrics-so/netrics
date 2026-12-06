"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { cn } from "@netrics/ui/lib/cn";

import {
  activeNav,
  shellVariant,
  workspaceAreas,
  type NavPermissions,
} from "@/lib/app-nav";
import { useT } from "@/lib/i18n/client";
import type { MenuPreference } from "@/lib/preferences";

import { AreaSwitcher } from "./area-switcher";
import { MenuEdgeToggle } from "./menu-edge-toggle";
import { MobileDrawer } from "./mobile-drawer";
import { AccountIdentity, WorkspaceIdentity } from "./placeholders";
import { ProjectSwitcher } from "./project-switcher";
import { SideNav, type MenuPlacement } from "./side-nav";
import { TopBar } from "./top-bar";
import { useMenuShortcut, useMenuState } from "./use-menu-state";

export interface AppShellProps {
  workspaceId: string;
  /** The user's workspaces, the current one among them. */
  workspaces: { id: string; name: string }[];
  /** The workspace's projects that are not archived. */
  projects: { id: string; name: string }[];
  /** The user's active project; null is "All projects" (#573). */
  activeProjectId: string | null;
  userName: string;
  permissions: NavPermissions;
  /** Sources needing attention (Sync health's badge). */
  attention: number;
  /** The menu state from MENU_COOKIE, for the first paint. */
  initialMenu: MenuPreference;
  children: ReactNode;
}

const MENU_ID = "shell-menu";

/**
 * The workspace app shell (spec "Shell", ADR 0033): the whole window, no
 * outer margin. A top bar, the left menu of the current area, and the
 * content container with a rounded top-left corner, the only part that
 * scrolls. The menu is full or minimized (logo, edge toggle, Cmd/Ctrl+B;
 * remembered per browser); phones get it as a drawer. The Studio keeps the
 * shell with the menu forced minimized; TV mode has no shell.
 *
 * The slots of later tasks are filled here: searchSlot (Task 10),
 * bellSlot and accountSlot (Task 9) in the top bar, workspaceSlot (Task
 * 9) at the bottom of the menu. Until then the account slot shows who is
 * signed in and the workspace slot which workspace this is, with the
 * project switcher.
 */
export function AppShell({
  workspaceId,
  workspaces,
  projects,
  activeProjectId,
  userName,
  permissions,
  attention,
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

  if (variant === "none") {
    return <>{children}</>;
  }

  const areas = workspaceAreas(workspaceId, permissions);
  const active = activeNav(pathname, workspaceId);
  const area = areas.find((entry) => entry.key === active?.area) ?? areas[0]!;
  const workspaceName =
    workspaces.find((workspace) => workspace.id === workspaceId)?.name ?? "";
  const menuLabel = t("menuNav", { area: t(`areas.${area.key}`) });

  // The menu's bottom keeps its layout while the menu toggles: the
  // project switcher stays where it is at the full menu's width (the
  // narrower menu clips it), fades out and becomes inert when minimized,
  // so the workspace below it never moves.
  const workspaceSlot = (placement: MenuPlacement) => {
    const hidden = placement === "rail" && minimized;
    return (
      <>
        {projects.length > 0 ? (
          <div
            data-slot="project-switcher-frame"
            inert={hidden}
            className={cn(
              "transition-opacity duration-fast ease-standard",
              placement === "rail" && "w-52",
              hidden && "opacity-0",
            )}
          >
            <ProjectSwitcher
              key={workspaceId}
              workspaceId={workspaceId}
              projects={projects}
              activeProjectId={activeProjectId}
            />
          </div>
        ) : null}
        <WorkspaceIdentity name={workspaceName} />
      </>
    );
  };
  const menu = (placement: MenuPlacement, onNavigate?: () => void) => (
    <SideNav
      area={area}
      activeItem={active?.item ?? null}
      pathname={pathname}
      minimized={placement === "rail" && minimized}
      placement={placement}
      attention={attention}
      workspaceSlot={workspaceSlot(placement)}
      onNavigate={onNavigate}
    />
  );

  return (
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
        accountSlot={<AccountIdentity userName={userName} />}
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
        <main
          id="main"
          data-testid="content"
          className={cn(
            "min-w-0 overflow-auto overscroll-contain rounded-tl-frame bg-surface max-phone:rounded-t-frame",
            variant === "full" && "px-8 py-7 max-phone:px-4 max-phone:py-5",
          )}
        >
          {children}
        </main>
        {variant === "full" ? (
          <MenuEdgeToggle
            minimized={minimized}
            onToggle={toggle}
            controls={MENU_ID}
          />
        ) : null}
      </div>
    </div>
  );
}
