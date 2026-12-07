import { describe, expect, it } from "vitest";

import { filterCommands, limitGroups } from "./filter";
import type { Command, CommandGroup } from "./registry";

function command(
  group: CommandGroup,
  label: string,
  more: Partial<Command> = {},
): Command {
  return { id: `${group}:${label}`, group, label, run() {}, ...more };
}

const ALL: Command[] = [
  command("dashboards", "Revenue overview"),
  command("actions", "Add a source"),
  command("pages", "Dashboards", { hint: "Build" }),
  command("recent", "Revenue overview", { id: "dashboards:Revenue overview" }),
  command("sources", "Stripe", { hint: "Stripe", keywords: ["payments"] }),
  command("pages", "Connected", { hint: "Data", keywords: ["sources"] }),
  command("actions", "Create dashboard"),
  command("screens", "Lobby TV"),
  command("pages", "Übersicht"),
];

const labels = (commands: Command[]) =>
  commands.map((entry) => `${entry.group}/${entry.label}`);

describe("filterCommands", () => {
  it("lists recent first, then pages and actions, for an empty query", () => {
    expect(labels(filterCommands(ALL, ""))).toEqual([
      "recent/Revenue overview",
      "pages/Dashboards",
      "pages/Connected",
      "pages/Übersicht",
      "actions/Add a source",
      "actions/Create dashboard",
    ]);
    // Blanks are an empty query too.
    expect(filterCommands(ALL, "   ")).toEqual(filterCommands(ALL, ""));
  });

  it("lists only the actions after a leading >", () => {
    expect(labels(filterCommands(ALL, ">"))).toEqual([
      "actions/Add a source",
      "actions/Create dashboard",
    ]);
    expect(labels(filterCommands(ALL, " > "))).toEqual([
      "actions/Add a source",
      "actions/Create dashboard",
    ]);
  });

  it("filters the actions by the rest of the query after >", () => {
    expect(labels(filterCommands(ALL, ">dash"))).toEqual([
      "actions/Create dashboard",
    ]);
    expect(labels(filterCommands(ALL, "> add"))).toEqual([
      "actions/Add a source",
    ]);
    // The page "Dashboards" matches "dash" but is not an action.
    expect(labels(filterCommands(ALL, ">dashboards"))).toEqual([]);
  });

  it("ignores case and accents", () => {
    expect(labels(filterCommands(ALL, "STRIPE"))).toEqual(["sources/Stripe"]);
    expect(labels(filterCommands(ALL, "lobby tv"))).toEqual([
      "screens/Lobby TV",
    ]);
    expect(labels(filterCommands(ALL, "ubersicht"))).toEqual([
      "pages/Übersicht",
    ]);
  });

  it("matches hints and keywords as well as labels", () => {
    expect(labels(filterCommands(ALL, "payments"))).toEqual(["sources/Stripe"]);
    // "Data" is the hint of Connected; "sources" its keyword, and in the
    // label of "Add a source".
    expect(labels(filterCommands(ALL, "data"))).toEqual(["pages/Connected"]);
    expect(labels(filterCommands(ALL, "source"))).toEqual([
      "pages/Connected",
      "actions/Add a source",
    ]);
  });

  it("matches every word of the query, in any order", () => {
    expect(labels(filterCommands(ALL, "overview rev"))).toEqual([
      "dashboards/Revenue overview",
    ]);
    expect(labels(filterCommands(ALL, "revenue stripe"))).toEqual([]);
  });

  it("puts label-prefix matches first within each group, in group order", () => {
    const many = [
      command("dashboards", "Team revenue"),
      command("pages", "Sync health", { keywords: ["revenue"] }),
      command("dashboards", "Revenue overview"),
      command("dashboards", "Old revenue (2024)"),
      command("dashboards", "Revenue daily"),
      command("actions", "Show revenue"),
    ];
    expect(labels(filterCommands(many, "revenue"))).toEqual([
      // pages before actions before dashboards (CommandGroup order)
      "pages/Sync health",
      "actions/Show revenue",
      // a label prefix, then a word in the label, in the order given
      "dashboards/Revenue overview",
      "dashboards/Revenue daily",
      "dashboards/Team revenue",
      "dashboards/Old revenue (2024)",
    ]);
  });

  it("never lists the recent copies when there is a query", () => {
    expect(labels(filterCommands(ALL, "revenue"))).toEqual([
      "dashboards/Revenue overview",
    ]);
  });

  it("returns nothing when nothing matches", () => {
    expect(filterCommands(ALL, "zzzz")).toEqual([]);
    expect(filterCommands(ALL, ">zzzz")).toEqual([]);
    expect(filterCommands([], "")).toEqual([]);
  });
});

describe("limitGroups", () => {
  it("keeps the first rows of each group and counts the rest", () => {
    const rows = [
      ...Array.from({ length: 5 }, (_, n) => command("dashboards", `D${n}`)),
      command("sources", "S"),
    ];
    const { shown, hidden } = limitGroups(rows, 3);
    expect(labels(shown)).toEqual([
      "dashboards/D0",
      "dashboards/D1",
      "dashboards/D2",
      "sources/S",
    ]);
    expect(hidden).toEqual(new Map([["dashboards", 2]]));
  });
});
