"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import type { Locale } from "@netrics/domain";
import {
  CommandDialog,
  CommandEmpty,
  CommandFooter,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandLoading,
  CommandMore,
  CommandNote,
} from "@netrics/ui/components/command";
import { BREAKPOINTS } from "@netrics/ui/lib/breakpoints";

import { useRouteRefresh } from "@/components/page/use-route-refresh";
import { workspaceAreas, type NavPermissions } from "@/lib/app-nav";
import {
  builtInCommands,
  type BuiltInActions,
  type BuiltInLabels,
} from "@/lib/commands/built-in";
import { filterCommands, limitGroups } from "@/lib/commands/filter";
import { namedCommands, type NamedLabels } from "@/lib/commands/named";
import {
  recentCommands,
  recentIds,
  rememberRecent,
} from "@/lib/commands/recent";
import {
  useRegisteredCommands,
  type Command,
  type CommandGroup as Group,
} from "@/lib/commands/registry";
import { useNamedThings } from "@/lib/commands/use-named-things";
import { useLocale, useT } from "@/lib/i18n/client";
import { confirmLeave } from "@/lib/leave-check";
import { useNotify } from "@/lib/notify/notify-provider";
import type { ProjectList } from "@/lib/project-scope";
import { useSignOut } from "@/lib/use-sign-out";

import { useNewWorkspaceFlyout } from "./new-workspace-flyout";
import { usePalette } from "./palette";
import { applyTheme, useShownTheme } from "./theme-setting";
import { saveLanguage } from "./language-setting";
import type { ProjectSwitch } from "./use-project-switch";
import { useShortcutLabel } from "./use-shortcut-label";

/*
 * The command palette (spec "Command palette", mockup ".pal"): Cmd/Ctrl+K
 * or the search pill opens it (palette.tsx). One field over grouped
 * results: recently opened items, pages and actions while nothing is
 * typed, then everything that matches, named things included; ">" first
 * keeps the actions only. Arrow keys move, Enter runs, Escape closes.
 *
 * CommandPalette is the view: it filters (lib/commands/filter.ts) the
 * commands it is given plus those pages register, remembers what was
 * opened (recent.ts), runs the chosen one after closing. ShellPalette
 * makes the shell's commands: the built-in pages and actions under the
 * member's permissions, and the named things, read again each time the
 * palette opens.
 *
 * Long lists: each group renders its first MAX_ROWS rows and says how
 * many more there are (typing narrows them), so a workspace with a few
 * hundred dashboards stays quick; long names are cut on one line.
 */

const MAX_ROWS = 50;

const valueOf = (command: Command) => `${command.group}:${command.id}`;

export interface CommandPaletteProps {
  /** Its own commands; those pages register come on top. */
  commands: readonly Command[];
  /** The named things are still loading. */
  loading?: boolean;
  /** Some of them could not be loaded: a one-line note. */
  failed?: boolean;
}

export function CommandPalette({
  commands,
  loading = false,
  failed = false,
}: CommandPaletteProps) {
  const t = useT("shell.palette");
  const notify = useNotify();
  const { open, setOpen } = usePalette();
  const registered = useRegisteredCommands();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState("");
  const [recent, setRecent] = useState<string[]>([]);

  // Each opening starts afresh: no query, the first row, recent re-read.
  // (Set while rendering, so the first frame already shows it.)
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setQuery("");
      setSelected("");
      setRecent(recentIds());
    }
  }

  const all = useMemo(() => {
    const known = [...commands, ...registered];
    return [...recentCommands(recent, known), ...known];
  }, [commands, registered, recent]);
  const results = useMemo(() => filterCommands(all, query), [all, query]);
  const { shown, hidden } = useMemo(
    () => limitGroups(results, MAX_ROWS),
    [results],
  );
  const current = shown.some((command) => valueOf(command) === selected)
    ? selected
    : shown[0]
      ? valueOf(shown[0])
      : "";
  // The selection stays on its row: rows that arrive later (named recent
  // items once the lists are in) never move it from under the user.
  if (open && current !== selected) setSelected(current);

  // A new query starts at the top of the list.
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (list.current) list.current.scrollTop = 0;
  }, [query]);

  const groups: { group: Group; commands: Command[] }[] = [];
  for (const command of shown) {
    const last = groups.at(-1);
    if (last?.group === command.group) last.commands.push(command);
    else groups.push({ group: command.group, commands: [command] });
  }

  const typed = query.trim();
  const searching = loading && typed !== "" && !typed.startsWith(">");

  // A command resolves when it handled its outcome (it reports what it
  // needs to); one that throws or rejects is reported here, once, in the
  // search pill (registry.tsx: the contract).
  function run(command: Command) {
    if (command.group !== "actions") rememberRecent(command.id);
    setOpen(false);
    void Promise.resolve()
      .then(() => command.run())
      .catch((error: unknown) => {
        console.error(error);
        notify({
          kind: "error",
          title: t("runFailed", { label: command.label }),
          detail: t("tryAgain"),
        });
      });
  }

  return (
    <CommandDialog
      open={open}
      onOpenChange={setOpen}
      title={t("title")}
      label={t("label")}
      value={current}
      onValueChange={setSelected}
      data-testid="command-palette"
    >
      <CommandInput
        value={query}
        onValueChange={(next) => {
          setQuery(next);
          setSelected("");
        }}
        placeholder={t("placeholder")}
        closeLabel={t("close")}
        closeKey={t("keys.escape")}
        onClose={() => setOpen(false)}
      />
      <CommandList ref={list} hidden={shown.length === 0}>
        {groups.map(({ group, commands: rows }) => {
          const more = hidden.get(group) ?? 0;
          return (
            <CommandGroup key={group} title={t(`groups.${group}`)}>
              {rows.map((command) => (
                <CommandItem
                  key={valueOf(command)}
                  value={valueOf(command)}
                  icon={command.icon}
                  hint={command.hint}
                  onSelect={() => run(command)}
                >
                  {command.label}
                </CommandItem>
              ))}
              {more > 0 ? (
                <CommandMore>{t("more", { count: more })}</CommandMore>
              ) : null}
            </CommandGroup>
          );
        })}
      </CommandList>
      {searching ? <CommandLoading>{t("loading")}</CommandLoading> : null}
      {shown.length === 0 && !searching ? (
        <CommandEmpty>{t("empty")}</CommandEmpty>
      ) : null}
      {failed ? <CommandNote>{t("failed")}</CommandNote> : null}
      <CommandFooter
        hints={[
          [t("keys.moveKey"), t("keys.move")],
          [t("keys.openKey"), t("keys.open")],
          [t("keys.actionsOnlyKey"), t("keys.actionsOnly")],
        ]}
      />
    </CommandDialog>
  );
}

/** The texts of the built-in pages and actions, from the shell's catalog. */
export function useBuiltInLabels(): BuiltInLabels {
  const t = useT("shell");
  return useMemo(
    () => ({
      area: (key) => t(`areas.${key}`),
      group: (key) => t(`groups.${key}`),
      item: (key) => t(`items.${key}`),
      action: (key) => t(`palette.actions.${key}`),
      language: (name) => t("palette.language", { language: name }),
    }),
    [t],
  );
}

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

  // Phones have the menu as a drawer: nothing to minimize.
  const phone =
    open && !window.matchMedia(`(min-width: ${BREAKPOINTS.phone}px)`).matches;

  const actions: BuiltInActions = {
    navigate,
    newWorkspace: () => newWorkspace.open(),
    setTheme: applyTheme,
    async setLanguage(next) {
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
    toggleMenu,
    async signOut() {
      // "stayed": the page asked and the user stayed; nothing to say.
      if ((await signOut()) === "failed") {
        notify({
          kind: "error",
          title: t("palette.signOutFailed"),
          detail: t("palette.tryAgain"),
        });
      }
    },
  };

  const namedLabels: NamedLabels = {
    allProjects: t("allProjects"),
    activeProject: t("palette.activeProject"),
    online: t("palette.online"),
    offline: t("palette.offline"),
    role: (role) => roles(role),
  };

  const commands = [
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
      labels: namedLabels,
      actions: {
        navigate,
        async switchProject(projectId, name) {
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
        },
      },
    }),
  ];

  return (
    <CommandPalette
      commands={commands}
      loading={named.loading}
      failed={named.failed}
    />
  );
}
