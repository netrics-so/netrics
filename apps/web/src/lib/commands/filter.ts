import { COMMAND_GROUPS, type Command, type CommandGroup } from "./registry";

/*
 * Which commands the palette lists for a query, and in which order (spec
 * "Command palette"). Pure: the palette shows exactly this, cmdk's own
 * filtering and sorting are off.
 *
 * - An empty query: recently opened items first, then every page and
 *   action. Named things only show once something is typed.
 * - A leading ">": actions only; the rest of the query filters them.
 * - Otherwise every word of the query must appear in the label, the hint
 *   or a keyword, ignoring case and accents ("ubersicht" finds
 *   "Übersicht"). Groups keep their order (COMMAND_GROUPS); within a
 *   group a label starting with the query comes first, then a label with
 *   a word starting with it, then the rest, each in the order given.
 *   The recent copies are not listed then: the originals are.
 */

const ORDER = new Map<CommandGroup, number>(
  COMMAND_GROUPS.map((group, index) => [group, index]),
);

/** Lower case, accents dropped, blanks collapsed. */
function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** 0 label prefix, 1 a word of the label starts with it, 2 elsewhere; null no match. */
function score(command: Command, needle: string): number | null {
  const label = fold(command.label);
  if (label.startsWith(needle)) return 0;
  if (label.split(" ").some((word) => word.startsWith(needle))) return 1;
  const all = fold(
    [command.label, command.hint ?? "", ...(command.keywords ?? [])].join(" "),
  );
  if (all.includes(needle)) return 2;
  const words = needle.split(" ");
  return words.length > 1 && words.every((word) => all.includes(word))
    ? 2
    : null;
}

function byGroup(commands: readonly Command[]): Command[] {
  return commands
    .map((command, index) => ({ command, index }))
    .sort(
      (a, b) =>
        ORDER.get(a.command.group)! - ORDER.get(b.command.group)! ||
        a.index - b.index,
    )
    .map(({ command }) => command);
}

export function filterCommands(
  all: readonly Command[],
  query: string,
): Command[] {
  let text = query.trim();
  if (text === "") {
    return byGroup(
      all.filter(
        (command) =>
          command.group === "recent" ||
          command.group === "pages" ||
          command.group === "actions",
      ),
    );
  }
  const actionsOnly = text.startsWith(">");
  if (actionsOnly) text = text.slice(1);
  const pool = all.filter((command) =>
    actionsOnly ? command.group === "actions" : command.group !== "recent",
  );
  const needle = fold(text);
  if (needle === "") return byGroup(pool);
  return pool
    .map((command, index) => ({ command, index, rank: score(command, needle) }))
    .filter((entry) => entry.rank !== null)
    .sort(
      (a, b) =>
        ORDER.get(a.command.group)! - ORDER.get(b.command.group)! ||
        a.rank! - b.rank! ||
        a.index - b.index,
    )
    .map(({ command }) => command);
}

/**
 * The first `max` rows of each group, and how many each group left out:
 * the palette renders a bounded list however many things a workspace has
 * (a few hundred dashboards), and says that typing more narrows it.
 */
export function limitGroups(
  commands: readonly Command[],
  max: number,
): { shown: Command[]; hidden: Map<CommandGroup, number> } {
  const counts = new Map<CommandGroup, number>();
  const hidden = new Map<CommandGroup, number>();
  const shown: Command[] = [];
  for (const command of commands) {
    const count = (counts.get(command.group) ?? 0) + 1;
    counts.set(command.group, count);
    if (count <= max) shown.push(command);
    else hidden.set(command.group, (hidden.get(command.group) ?? 0) + 1);
  }
  return { shown, hidden };
}
