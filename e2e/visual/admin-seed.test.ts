import type { TestInfo } from "@playwright/test";
import { describe, expect, it } from "vitest";

import { adminAddresses, seedTag } from "./admin-seed.ts";

/** The parts of a TestInfo seedTag reads. */
function info(project: string, ...titlePath: string[]): TestInfo {
  return { project: { name: project }, titlePath } as unknown as TestInfo;
}

const TITLE = ["admin.visual.spec.ts", "team", "laptop-en-light", "team"];

describe("seedTag", () => {
  it("is 8 hex digits, the same for the same test", () => {
    const tag = seedTag(info("chromium", ...TITLE));
    expect(tag).toMatch(/^[0-9a-f]{8}$/);
    expect(seedTag(info("chromium", ...TITLE))).toBe(tag);
    expect(seedTag(info("chromium", ...TITLE), "")).toBe(tag);
  });

  it("differs for another project, title or salt", () => {
    const tag = seedTag(info("chromium", ...TITLE));
    const others = [
      seedTag(info("webkit", ...TITLE)),
      seedTag(info("chromium", ...TITLE.slice(0, -1), "team-flyout")),
      seedTag(info("chromium", ...TITLE.slice(0, 2), "phone-en-light", "team")),
      seedTag(info("chromium", ...TITLE), "a"),
      seedTag(info("chromium", ...TITLE), "b"),
    ];
    expect(new Set([tag, ...others]).size).toBe(others.length + 1);
  });

  it("does not run the title's parts together", () => {
    expect(seedTag(info("chromium", "ab", "c"))).not.toBe(
      seedTag(info("chromium", "a", "bc")),
    );
  });
});

describe("adminAddresses", () => {
  it("names each person under example.org with the tag", () => {
    expect(adminAddresses("3fa9c1d2")).toEqual({
      owner: "robin.3fa9c1d2@example.org",
      admin: "kim.3fa9c1d2@example.org",
      editor: "dana.3fa9c1d2@example.org",
      viewer: "lee.3fa9c1d2@example.org",
      invited: "jo.3fa9c1d2@example.org",
    });
  });

  it("with longAddress the owner's address is the long one, the others as before", () => {
    const long = adminAddresses("3fa9c1d2", { longAddress: true });
    expect(long.owner).toBe(
      "alexandra-katharina.schneider-hohenzollern.3fa9c1d2@example.org",
    );
    expect(long.owner.length).toBeGreaterThan(60);
    expect({ ...long, owner: "" }).toEqual({
      ...adminAddresses("3fa9c1d2"),
      owner: "",
    });
  });
});
