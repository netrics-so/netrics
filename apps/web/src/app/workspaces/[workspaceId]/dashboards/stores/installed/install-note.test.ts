import { describe, expect, it } from "vitest";

import { installNote, locksApps } from "./install-note";

const base = {
  error: null,
  updateAvailable: false,
  newerVersion: false,
  openUpdate: null,
} as Parameters<typeof installNote>[0];
const openUpdate = (published: boolean[]) =>
  ({
    drafts: published.map((done, at) => ({
      recordId: `r${at}`,
      published: done,
    })),
  }) as unknown as Parameters<typeof installNote>[0]["openUpdate"];

describe("installNote: the Apps tab is held exactly when the server refuses", () => {
  it("an open update with unpublished drafts holds the apps, with its reason", () => {
    const note = installNote({
      ...base,
      openUpdate: openUpdate([true, false]),
    });
    expect(note).toBe("unpublished");
    expect(locksApps(note)).toBe(true);
  });

  it("an open update whose drafts are all published (or has none) leaves them editable", () => {
    for (const drafts of [[true, true], []]) {
      const note = installNote({ ...base, openUpdate: openUpdate(drafts) });
      expect(note).toBeNull();
      expect(locksApps(note)).toBe(false);
    }
    // With an update for changed apps on offer, only the info note.
    expect(
      installNote({
        ...base,
        updateAvailable: true,
        openUpdate: openUpdate([true]),
      }),
    ).toBe("appsFollow");
  });

  it("no baseline, and a newer template version first, hold them too", () => {
    expect(
      installNote({ ...base, error: "store_template_baseline_unavailable" }),
    ).toBe("unavailable");
    expect(
      installNote({ ...base, updateAvailable: true, newerVersion: true }),
    ).toBe("updateFirst");
    expect(locksApps("unavailable")).toBe(true);
    expect(locksApps("updateFirst")).toBe(true);
    expect(locksApps("appsFollow")).toBe(false);
    expect(locksApps(null)).toBe(false);
  });
});
