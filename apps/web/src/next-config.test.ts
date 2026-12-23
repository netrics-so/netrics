import { describe, expect, it } from "vitest";

import nextConfig from "../next.config";

/*
 * The web server's own headers (spec "One change to the web server's own
 * headers", Review Focus 5): the entry pages whose URLs hold a
 * single-use token, sign-in included (its `next` can hold an invitation's
 * link), are served with no referrer and no store, as the
 * OAuth callbacks are. Next applies every matching entry in order and a
 * later one wins for the same header, so each must come after the
 * catch-all that sets `strict-origin-when-cross-origin`.
 */

const TOKEN_PAGES = [
  "/reset-password",
  "/setup",
  "/invite/:path*",
  "/confirm-email",
  "/login",
];

describe("next.config headers", () => {
  it("each token page carries Referrer-Policy no-referrer and Cache-Control no-store, and comes after the catch-all entry", async () => {
    const entries = await nextConfig.headers!();
    const catchAll = entries.findIndex((entry) => entry.source === "/:path*");
    expect(catchAll).toBeGreaterThanOrEqual(0);
    expect(
      entries[catchAll]!.headers.find((h) => h.key === "Referrer-Policy")
        ?.value,
    ).toBe("strict-origin-when-cross-origin");
    for (const source of TOKEN_PAGES) {
      const matching = entries
        .map((entry, index) => ({ entry, index }))
        .filter(({ entry }) => entry.source === source);
      expect(matching, source).toHaveLength(1);
      const { entry, index } = matching[0]!;
      expect(index, source).toBeGreaterThan(catchAll);
      expect(entry.headers).toEqual([
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "Cache-Control", value: "no-store" },
      ]);
      // Nothing that only applies under a condition.
      expect(entry).not.toHaveProperty("has");
      expect(entry).not.toHaveProperty("missing");
    }
  });

  it("the OAuth callbacks keep theirs", async () => {
    const entries = await nextConfig.headers!();
    const oauth = entries.find((entry) => entry.source === "/oauth/:path*");
    expect(oauth?.headers).toEqual([
      { key: "Referrer-Policy", value: "no-referrer" },
      { key: "Cache-Control", value: "no-store" },
    ]);
  });
});
