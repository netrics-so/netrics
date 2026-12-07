import type { Command } from "./registry";

/*
 * What was recently opened from the palette, for this browser (spec
 * "Command palette": recent items when the query is empty). Ids only,
 * newest first, at most RECENT_MAX, in localStorage. Storage that is
 * missing, refuses (private mode, quota) or holds something unusable
 * reads as an empty list and is never an error.
 */

export const RECENT_KEY = "netrics.palette.recent";
export const RECENT_MAX = 8;

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function recentIds(): string[] {
  try {
    const raw = storage()?.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((id): id is string => typeof id === "string" && id !== "")
      .slice(0, RECENT_MAX);
  } catch {
    return [];
  }
}

export function rememberRecent(id: string): void {
  const ids = [id, ...recentIds().filter((other) => other !== id)].slice(
    0,
    RECENT_MAX,
  );
  try {
    storage()?.setItem(RECENT_KEY, JSON.stringify(ids));
  } catch {
    // Not remembered this time; the palette works as before.
  }
}

/**
 * The recent group: a copy of each known command an id names, in the
 * ids' order; ids of things that are gone (or of another workspace) are
 * left out.
 */
export function recentCommands(
  ids: readonly string[],
  known: readonly Command[],
): Command[] {
  const byId = new Map<string, Command>();
  for (const command of known) {
    if (command.group !== "recent" && !byId.has(command.id)) {
      byId.set(command.id, command);
    }
  }
  return ids.flatMap((id) => {
    const command = byId.get(id);
    return command ? [{ ...command, group: "recent" as const }] : [];
  });
}
