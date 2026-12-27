"use client";

import { useEffect, useMemo, useRef, useState } from "react";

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

import type { BuiltInLabels } from "@/lib/commands/built-in";
import { filterCommands, limitGroups } from "@/lib/commands/filter";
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

import { usePalette } from "./palette";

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
 * (shell-palette.tsx) makes the shell's commands.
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
