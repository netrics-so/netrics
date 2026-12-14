import { describe, expect, it, vi } from "vitest";

import { generateMetadata } from "./page";

// The builder page's title (#1197): a reopened draft names it.

const draft = vi.fn();
vi.mock("@/lib/session", () => ({
  requireSession: async () => ({ forwarded: new Headers() }),
}));
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  getCustomApiDefinitionDraft: (...args: unknown[]) => draft(...args),
}));
vi.mock("@/lib/i18n/server", () => ({
  getT: async (namespace: string) => (key: string) => `${namespace}.${key}`,
}));

const DRAFT = "33333333-3333-4333-8333-333333333333";
const title = async (query: Record<string, string>) =>
  (
    await generateMetadata({
      params: Promise.resolve({ workspaceId: "w" }),
      searchParams: Promise.resolve(query),
    })
  ).title;

describe("the builder page's title", () => {
  it("a reopened draft: its name", async () => {
    draft.mockResolvedValueOnce({ draft: { name: "Shop API" } });
    expect(await title({ resume: DRAFT })).toBe("Shop API · netrics");
    expect(draft).toHaveBeenCalledWith(expect.any(Headers), "w", DRAFT);
  });

  it("a new one, a finished one or a malformed id: Build a custom API", async () => {
    expect(await title({})).toBe("customApi.title.new · netrics");
    draft.mockResolvedValueOnce(null);
    expect(await title({ resume: DRAFT })).toBe(
      "customApi.title.new · netrics",
    );
    draft.mockRejectedValueOnce(new Error("down"));
    expect(await title({ resume: DRAFT })).toBe(
      "customApi.title.new · netrics",
    );
    draft.mockClear();
    expect(await title({ resume: "not-an-id" })).toBe(
      "customApi.title.new · netrics",
    );
    expect(draft).not.toHaveBeenCalled();
  });
});
