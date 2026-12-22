import { LOCALE_NAMES, SUPPORTED_LOCALES, type Locale } from "@netrics/domain";

import {
  workspacePath,
  type AreaKey,
  type NavArea,
  type NavGroupKey,
  type NavKey,
  type NavPermissions,
} from "@/lib/app-nav";
import { newDashboardHref, pairHref } from "@/lib/build-links";
import type { ThemePreference } from "@/lib/preferences";

import type { Command } from "./registry";

/*
 * The palette's pages and actions (spec "Command palette"): every menu
 * item of every area the member sees, and the actions add source, create
 * dashboard, pair a screen, invite a teammate, create a workspace (the
 * shell's New workspace flyout; anyone may), switch theme, switch
 * language, minimize or expand the menu and sign out. Permission rules
 * apply: what the member may not do is not listed. Pure: the texts and
 * what running does come in through `labels` and `actions`.
 */

export type ActionKey =
  | "addSource"
  | "createDashboard"
  | "pairScreen"
  | "invite"
  | "createWorkspace"
  | "themeSystem"
  | "themeLight"
  | "themeDark"
  | "languageAuto"
  | "minimizeMenu"
  | "expandMenu"
  | "signOut";

export interface BuiltInLabels {
  area(key: AreaKey): string;
  group(key: NavGroupKey): string;
  item(key: NavKey): string;
  action(key: ActionKey): string;
  /** "Switch language to {name}", the name in its own language. */
  language(name: string): string;
}

export interface BuiltInActions {
  navigate(href: string): void;
  /** Opens the shell's New workspace flyout (useNewWorkspaceFlyout). */
  newWorkspace(): void;
  setTheme(theme: ThemePreference): void;
  setLanguage(locale: Locale | null): void | Promise<void>;
  toggleMenu(): void;
  signOut(): void | Promise<void>;
}

export interface BuiltInContext {
  workspaceId: string;
  /** workspaceAreas(workspaceId, permissions): what the menu shows. */
  areas: readonly NavArea[];
  permissions: NavPermissions;
  /** The theme shown now; the others are offered. */
  theme: ThemePreference;
  /** The stored language, null is Auto; the others are offered. */
  language: Locale | null;
  /** The menu as it is; null where it cannot be toggled (the Studio, phones). */
  menu: "full" | "minimized" | null;
  /** The menu shortcut's label ("⌘B"), shown beside the menu action. */
  menuShortcut?: string;
  labels: BuiltInLabels;
  actions: BuiltInActions;
}

/** The team page's invitation field (members-manager.tsx). */
const INVITE_HASH = "#invite-email";

const THEMES: readonly { theme: ThemePreference; key: ActionKey }[] = [
  { theme: "system", key: "themeSystem" },
  { theme: "light", key: "themeLight" },
  { theme: "dark", key: "themeDark" },
];

export function builtInCommands(ctx: BuiltInContext): Command[] {
  const { workspaceId, permissions, labels, actions } = ctx;
  const at = (route: string) => workspacePath(workspaceId, route);
  const go = (href: string) => () => actions.navigate(href);

  const pages: Command[] = ctx.areas.flatMap((area) =>
    area.groups.flatMap((group) =>
      group.items.map((item) => ({
        id: `page:${item.key}`,
        group: "pages" as const,
        label: labels.item(item.key),
        hint: labels.area(area.key),
        icon: item.icon,
        keywords: group.key ? [labels.group(group.key)] : [],
        run: go(item.href),
      })),
    ),
  );

  const action = (
    id: string,
    key: ActionKey,
    icon: Command["icon"],
    run: Command["run"],
    hint?: string,
  ): Command => ({
    id: `action:${id}`,
    group: "actions",
    label: labels.action(key),
    icon,
    run,
    ...(hint ? { hint } : {}),
  });

  const list: (Command | false)[] = [
    permissions.createConnections &&
      action("add-source", "addSource", "plus", go(at("connections/new"))),
    permissions.createDashboards === true &&
      action(
        "create-dashboard",
        "createDashboard",
        "dashboard",
        go(newDashboardHref(workspaceId)),
      ),
    permissions.viewDevices &&
      permissions.manageDevices === true &&
      action("pair-screen", "pairScreen", "screen", go(pairHref(workspaceId))),
    permissions.addMembers === true &&
      action("invite", "invite", "team", go(`${at("team")}${INVITE_HASH}`)),
    action("create-workspace", "createWorkspace", "plus", () =>
      actions.newWorkspace(),
    ),
    ...THEMES.filter(({ theme }) => theme !== ctx.theme).map(({ theme, key }) =>
      action(`theme-${theme}`, key, `theme-${theme}`, () =>
        actions.setTheme(theme),
      ),
    ),
    ctx.language !== null &&
      action("language-auto", "languageAuto", "language", () =>
        actions.setLanguage(null),
      ),
    ...SUPPORTED_LOCALES.filter((locale) => locale !== ctx.language).map(
      (locale): Command => ({
        id: `action:language-${locale}`,
        group: "actions",
        label: labels.language(LOCALE_NAMES[locale]),
        icon: "language",
        run: () => actions.setLanguage(locale),
      }),
    ),
    ctx.menu !== null &&
      action(
        "menu",
        ctx.menu === "full" ? "minimizeMenu" : "expandMenu",
        ctx.menu === "full" ? "menu-minimize" : "menu-expand",
        () => actions.toggleMenu(),
        ctx.menuShortcut,
      ),
    action("sign-out", "signOut", "sign-out", () => actions.signOut()),
  ];

  return [
    ...pages,
    ...list.filter((entry): entry is Command => entry !== false),
  ];
}
