import { beforeEach, describe, expect, it, vi } from "vitest";

/*
 * The source page's title (#1500): Next reads a page's metadata whatever
 * its layout renders, so while the session cannot be checked (the API
 * cannot be reached) the title falls back to the app's own instead of
 * failing outside the workspace layout's "netrics cannot be reached". A
 * real "no session" still redirects (with `next`), and any other failure
 * still fails.
 */

const requireSession = vi.fn();
vi.mock("@/lib/session", async (original) => ({
  ...(await original<typeof import("@/lib/session")>()),
  requireSession: () => requireSession() as unknown,
}));
const loadConnection = vi.fn();
vi.mock("./load-connection", () => ({
  loadConnection: (...args: unknown[]) => loadConnection(...args) as unknown,
}));

const { ApiUnreachableError } = await import("@/lib/session");
const { generateMetadata } = await import("./page");

const props = {
  params: Promise.resolve({ workspaceId: "w1", connectionId: "c1" }),
  searchParams: Promise.resolve({}),
} as unknown as Parameters<typeof generateMetadata>[0];

beforeEach(() => {
  requireSession.mockReset();
  loadConnection.mockReset();
});

describe("the source page's metadata", () => {
  it("names the source", async () => {
    requireSession.mockResolvedValue({ forwarded: new Headers() });
    loadConnection.mockResolvedValue({ connection: { name: "Demo sites" } });
    expect(await generateMetadata(props)).toEqual({
      title: "Demo sites · netrics",
    });
  });

  it("the session cannot be checked: no title of its own, no failure", async () => {
    requireSession.mockRejectedValue(new ApiUnreachableError());
    expect(await generateMetadata(props)).toEqual({});
    expect(loadConnection).not.toHaveBeenCalled();
  });

  it("a redirect to sign in or any other failure goes on", async () => {
    requireSession.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(generateMetadata(props)).rejects.toThrow("NEXT_REDIRECT");
  });
});
