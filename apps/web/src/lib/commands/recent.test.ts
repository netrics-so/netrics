// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  RECENT_KEY,
  RECENT_MAX,
  recentCommands,
  recentIds,
  rememberRecent,
} from "./recent";
import type { Command } from "./registry";

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("recent commands", () => {
  it("lists what was opened, newest first", () => {
    rememberRecent("page:goals");
    rememberRecent("dashboard:a");
    rememberRecent("source:b");
    expect(recentIds()).toEqual(["source:b", "dashboard:a", "page:goals"]);
  });

  it("keeps at most eight", () => {
    expect(RECENT_MAX).toBe(8);
    for (let n = 0; n < 12; n += 1) rememberRecent(`dashboard:${n}`);
    expect(recentIds()).toEqual(
      [11, 10, 9, 8, 7, 6, 5, 4].map((n) => `dashboard:${n}`),
    );
  });

  it("moves an id opened again to the front, once", () => {
    rememberRecent("a");
    rememberRecent("b");
    rememberRecent("c");
    rememberRecent("a");
    expect(recentIds()).toEqual(["a", "c", "b"]);
  });

  it("yields an empty list for a corrupted stored value", () => {
    for (const value of ["{not json", '"a"', "42", '{"a":1}', "null"]) {
      localStorage.setItem(RECENT_KEY, value);
      expect(recentIds(), value).toEqual([]);
    }
    // Entries that are not ids are dropped, the rest kept.
    localStorage.setItem(RECENT_KEY, JSON.stringify(["a", 3, null, "", "b"]));
    expect(recentIds()).toEqual(["a", "b"]);
    // And remembering starts over from what is usable.
    localStorage.setItem(RECENT_KEY, "{not json");
    rememberRecent("x");
    expect(recentIds()).toEqual(["x"]);
  });

  it("does nothing, and lists nothing, when storage throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("denied", "SecurityError");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    expect(() => rememberRecent("a")).not.toThrow();
    expect(recentIds()).toEqual([]);
  });

  it("resolves ids to recent copies of known commands, unknown ids ignored", () => {
    const run = vi.fn();
    const known: Command[] = [
      { id: "page:goals", group: "pages", label: "Goals", hint: "Build", run },
      { id: "dashboard:a", group: "dashboards", label: "Revenue", run },
    ];
    const resolved = recentCommands(
      ["dashboard:a", "dashboard:gone", "page:goals"],
      known,
    );
    expect(
      resolved.map(({ id, group, label }) => ({ id, group, label })),
    ).toEqual([
      { id: "dashboard:a", group: "recent", label: "Revenue" },
      { id: "page:goals", group: "recent", label: "Goals" },
    ]);
    expect(resolved[1]!.hint).toBe("Build");
    resolved[0]!.run();
    expect(run).toHaveBeenCalledTimes(1);
  });
});
