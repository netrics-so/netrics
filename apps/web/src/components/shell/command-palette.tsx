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

import { setMyLocale } from "@/lib/api";
import { workspaceAreas, type NavPermissions } from "@/lib/app-nav";
import {
  builtInCommands,
  type BuiltInActions,
  type BuiltInLabels,
} from "@/lib/commands/built-in";
import { filterCommands, limitGroups } from "@/lib/commands/filter";
import {
  loadNamedThings,
  namedCommands,
  NO_NAMED_THINGS,
  type NamedLabels,
  type NamedThings,
} from "@/lib/commands/named";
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
import { useT } from "@/lib/i18n/client";
import { useNotify } from "@/lib/notify/notify-provider";
import { useSignOut } from "@/lib/use-sign-out";

import { usePalette } from "./palette";
import { applyTheme, useShownTheme } from "./theme-setting";
import { switchProject } from "./use-project-switch";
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
 * member's permissions, and the named things, loaded once when the
 * palette first opens.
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

  function run(command: Command) {
    if (command.group !== "actions") rememberRecent(command.id);
    setOpen(false);
    // The command reports its own outcome (a notice); nothing waits here.
    void Promise.resolve()
      .then(() => command.run())
      .catch(() => {});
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
      <CommandList ref={list}>
        {groups.map(({ group, commands: rows }) => {
          const more = hidden.get(group) ?? 0;
          return (
            <CommandGroup key={group} heading={t(`groups.${group}`)}>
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
        {searching ? <CommandLoading>{t("loading")}</CommandLoading> : null}
        {shown.length === 0 && !searching ? (
          <CommandEmpty>{t("empty")}</CommandEmpty>
        ) : null}
      </CommandList>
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
 * Goes to `href` in the app. A link into the page already shown with a
 * hash (create dashboard, invite) sets the hash, so the page hears it
 * (hashchange) and opens what it names.
 */
function useNavigate(): (href: string) => void {
  const router = useRouter();
  return (href) => {
    const url = new URL(href, window.location.href);
    const here = window.location;
    if (
      url.hash &&
      url.pathname === here.pathname &&
      url.search === here.search
    ) {
      if (here.hash === url.hash) {
        // Asked again: clear it first, or nothing would change.
        history.replaceState(history.state, "", url.pathname + url.search);
      }
      here.hash = url.hash;
      return;
    }
    router.push(href);
  };
}

type Named = { id: string; name: string };

export interface ShellPaletteProps {
  workspaceId: string;
  workspaces: readonly Named[];
  projects: readonly Named[];
  activeProjectId: string | null;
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
  language,
  permissions,
  menu,
  toggleMenu,
}: ShellPaletteProps) {
  const t = useT("shell");
  const roles = useT("common.roles");
  const router = useRouter();
  const notify = useNotify();
  const { open } = usePalette();
  const { signOut } = useSignOut();
  const theme = useShownTheme();
  const menuShortcut = useShortcutLabel("B");
  const navigate = useNavigate();
  const labels = useBuiltInLabels();

  // The named things: once, when the palette first opens.
  const [named, setNamed] = useState<{
    things: NamedThings;
    loading: boolean;
    failed: boolean;
  }>({ things: NO_NAMED_THINGS, loading: false, failed: false });
  const load = useRef<"idle" | "loading" | "done">("idle");
  const viewDevices = permissions.viewDevices;
  useEffect(() => {
    if (!open || load.current !== "idle") return;
    load.current = "loading";
    setNamed((state) => ({ ...state, loading: true }));
    void loadNamedThings(workspaceId, { viewDevices }).then(
      ({ things, failed }) => {
        load.current = "done";
        setNamed({ things, loading: false, failed });
      },
    );
  }, [open, workspaceId, viewDevices]);

  // Phones have the menu as a drawer: nothing to minimize.
  const phone =
    open && !window.matchMedia(`(min-width: ${BREAKPOINTS.phone}px)`).matches;

  const actions: BuiltInActions = {
    navigate,
    setTheme: applyTheme,
    async setLanguage(locale) {
      try {
        await setMyLocale(locale);
        router.refresh();
      } catch {
        notify({
          kind: "error",
          title: t("palette.languageFailed"),
          detail: t("palette.tryAgain"),
        });
      }
    },
    toggleMenu,
    async signOut() {
      if (!(await signOut())) {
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
          const outcome = await switchProject(
            workspaceId,
            projectId,
            router.refresh,
          );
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
