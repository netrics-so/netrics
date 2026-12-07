"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import type { IconName } from "@netrics/ui/components/icon";

/*
 * The command palette's commands (spec "Command palette"): what one row
 * of the palette is, the groups it shows them in, and the small registry
 * through which a page adds its own commands while it is mounted ("Sync
 * now" on a source's page, say). The built-in pages and actions
 * (built-in.ts) and the named things (named.ts) are made by the palette
 * itself; filtering is filter.ts; nothing here knows how they look.
 */

/** The palette's groups, in the order it shows them. */
export const COMMAND_GROUPS = [
  "recent",
  "pages",
  "actions",
  "dashboards",
  "sources",
  "screens",
  "goals",
  "people",
  "projects",
  "workspaces",
] as const;

export type CommandGroup = (typeof COMMAND_GROUPS)[number];

export interface Command {
  /** Unique among the palette's commands; recent remembers it. */
  id: string;
  group: CommandGroup;
  label: string;
  /** Quieter text at the end of the row (an area, a kind, a shortcut). */
  hint?: string;
  icon?: IconName;
  /** More words it is found by (an email, another name). */
  keywords?: string[];
  /**
   * Runs after the palette has closed. The contract:
   * - return (or resolve) when the command has handled its outcome:
   *   it reports success or a failure it understands itself (a notice
   *   with useNotify, a message on its page), and the palette says
   *   nothing more;
   * - throw (or reject) for anything else: the palette logs it
   *   (console.error) and shows one generic error notice in the search
   *   pill ("Could not do …"). So never report and then reject: that
   *   would notify twice.
   * A command that leaves the page must ask first where changes would be
   * lost (lib/leave-check `confirmLeave()`); the built-in ones do.
   */
  run: () => void | Promise<void>;
}

/** The commands pages registered, by owner (one per mounted component). */
export interface CommandRegistry {
  set(owner: object, commands: readonly Command[]): void;
  remove(owner: object): void;
  subscribe(listener: () => void): () => void;
  /** Every owner's commands in the order the owners came; stable between changes. */
  snapshot(): readonly Command[];
}

export function createCommandRegistry(): CommandRegistry {
  const owners = new Map<object, readonly Command[]>();
  const listeners = new Set<() => void>();
  let snapshot: readonly Command[] = [];
  const changed = () => {
    snapshot = [...owners.values()].flat();
    for (const listener of listeners) listener();
  };
  return {
    set(owner, commands) {
      owners.set(owner, commands);
      changed();
    },
    remove(owner) {
      if (owners.delete(owner)) changed();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    snapshot: () => snapshot,
  };
}

const RegistryContext = createContext<CommandRegistry | null>(null);

/** The registry of everything inside it (the shell, the gallery's palette). */
export function CommandRegistryProvider({ children }: { children: ReactNode }) {
  const [registry] = useState(createCommandRegistry);
  return (
    <RegistryContext.Provider value={registry}>
      {children}
    </RegistryContext.Provider>
  );
}

/**
 * Adds `commands` to the palette while the calling component is mounted;
 * the latest ones count (pass the current labels and handlers; memoize
 * the array). Leave a command out while it cannot run (its page is busy),
 * as its button would be disabled. See Command.run for how outcomes are
 * reported. Outside a registry (no shell) it does nothing.
 */
export function useRegisterCommands(commands: Command[]): void {
  const registry = useContext(RegistryContext);
  const owner = useRef<object>({});
  useEffect(() => {
    registry?.set(owner.current, commands);
  }, [registry, commands]);
  useEffect(() => {
    const own = owner.current;
    return () => registry?.remove(own);
  }, [registry]);
}

const NONE: readonly Command[] = [];
const noSubscription = () => () => {};

/** The registered commands, for the palette. */
export function useRegisteredCommands(): readonly Command[] {
  const registry = useContext(RegistryContext);
  return useSyncExternalStore(
    registry?.subscribe ?? noSubscription,
    registry?.snapshot ?? (() => NONE),
    () => NONE,
  );
}
