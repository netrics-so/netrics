import { beforeEach, describe, expect, it, vi } from "vitest";

/*
 * The approval page's session check (#1500): only an API that says there
 * is no session sends the person to sign in (with the page as `next`);
 * an API that cannot be asked fails the page on its own address, so a
 * signed-in person keeps the code they scanned and their cookie.
 */

const readSession = vi.fn();
vi.mock("@/lib/session", () => ({
  readSession: (headers: Headers) => readSession(headers) as unknown,
  getSessionUser: async (headers: Headers) =>
    ((await readSession(headers)) as { user: unknown }).user,
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string): never => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
const listWorkspaces = vi.fn();
vi.mock("@/lib/api", () => ({
  listWorkspaces: () => listWorkspaces() as unknown,
  listDashboards: async () => ({ dashboards: [] }),
  listProjects: async () => ({ projects: [] }),
}));

const { default: ApproveDevicePage } = await import("./page");

const open = () =>
  ApproveDevicePage({ searchParams: Promise.resolve({ code: "ABCD-2345" }) });

beforeEach(() => {
  readSession.mockReset();
  listWorkspaces.mockReset();
});

describe("ApproveDevicePage", () => {
  it("an API that cannot be asked fails the page; nobody is sent to sign in", async () => {
    readSession.mockResolvedValue({ state: "unknown", user: null });
    const failure = await open().catch((error: Error) => error);
    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).not.toMatch(/^REDIRECT/);
    expect(listWorkspaces).not.toHaveBeenCalled();
  });

  it("no session: sign in, back to this page with its code", async () => {
    readSession.mockResolvedValue({ state: "signed-out", user: null });
    await expect(open()).rejects.toThrow(
      /^REDIRECT:\/login\?next=%2Fdevices%2Fapprove/,
    );
  });
});
