import { describe, expect, it } from "vitest";

import { safeNextPath } from "./next-path";

/*
 * `next` as each caller receives it: the sign-in page reads it from the
 * query (decoded once by the URL parser), and the server redirect and the
 * client navigation then resolve the result against the app's origin.
 * Every value either stays a path of this origin or is refused.
 */

const APP = "https://app.example";

/** Where a browser goes with what safeNextPath returned (or "/"). */
function lands(raw: string): URL {
  return new URL(safeNextPath(raw) ?? "/", APP);
}

describe("safeNextPath", () => {
  it("keeps same-origin paths, with query, hash and encoded characters", () => {
    expect(safeNextPath("/invite/abc")).toBe("/invite/abc");
    expect(safeNextPath("/workspaces/1?tab=x")).toBe("/workspaces/1?tab=x");
    expect(safeNextPath("/workspaces/1/team#members")).toBe(
      "/workspaces/1/team#members",
    );
    expect(safeNextPath("/devices/approve?code=ACDE-FGHJ")).toBe(
      "/devices/approve?code=ACDE-FGHJ",
    );
    expect(safeNextPath("/invite/a%2Bb%3D")).toBe("/invite/a%2Bb%3D");
    expect(safeNextPath("/search?q=a%20b")).toBe("/search?q=a%20b");
    expect(safeNextPath("/x?discount=100%")).toBe("/x?discount=100%");
    expect(safeNextPath("/")).toBe("/");
  });

  it("returns the path as the browser resolves it", () => {
    expect(safeNextPath("/a/../b")).toBe("/b");
    expect(safeNextPath("/café")).toBe("/caf%C3%A9");
  });

  it("refuses anything that could leave the origin", () => {
    for (const value of [
      "//evil.example.com",
      "///evil.example.com",
      "https://evil.example.com",
      "http:evil.example.com",
      "javascript:alert(1)",
      "/\\evil.example.com",
      "\\\\evil.example.com",
      "evil",
      "",
      undefined,
      null,
      42,
      ["/a"],
    ]) {
      expect(safeNextPath(value), String(value)).toBeNull();
    }
  });

  it("refuses control characters and whitespace, as given and decoded", () => {
    const controls = [
      ...Array.from({ length: 0x20 }, (_, code) => String.fromCharCode(code)),
      "\u007f",
    ];
    for (const control of controls) {
      const hex = control.charCodeAt(0).toString(16).padStart(2, "0");
      for (const value of [
        `/${control}/evil.example`,
        `/x${control}y`,
        `/%${hex}/evil.example`,
        `/x%${hex.toUpperCase()}y`,
      ])
        expect(safeNextPath(value), JSON.stringify(value)).toBeNull();
    }
    for (const value of [
      " /x",
      "/ /evil.example",
      "/x ",
      "/\t/evil.example",
      "/\n/evil.example",
      "/\r/evil.example",
      "/%09/evil.example",
      "/%0a/evil.example",
      "/%0D/evil.example",
    ])
      expect(safeNextPath(value), JSON.stringify(value)).toBeNull();
  });

  it("refuses a decoded // or backslash at the start", () => {
    for (const value of [
      "/%2F%2Fevil.example",
      "/%2fevil.example",
      "/%5Cevil.example",
      "/%5C%5Cevil",
    ])
      expect(safeNextPath(value), value).toBeNull();
  });

  it("refuses API routes: they are not pages", () => {
    expect(safeNextPath("/api/auth/sign-out")).toBeNull();
    expect(safeNextPath("/api")).toBeNull();
    expect(safeNextPath("/apis")).toBe("/apis");
  });

  it("whatever comes in, the browser stays on the app's origin", () => {
    for (const value of [
      "/\t/evil.example",
      "/\n/evil.example",
      "/%09/evil.example",
      "/%2F%2Fevil.example",
      "//evil.example",
      "/\\evil.example",
      "https://evil.example",
      "javascript:alert(1)",
      "/workspaces/1/team",
    ]) {
      expect(lands(value).origin, JSON.stringify(value)).toBe(APP);
      // The query parser hands the page the decoded value too.
      const query = new URL(
        `/login?next=${encodeURIComponent(value)}`,
        APP,
      ).searchParams.get("next")!;
      expect(lands(query).origin, JSON.stringify(query)).toBe(APP);
    }
  });
});
