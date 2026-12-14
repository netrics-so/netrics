import { beforeEach, describe, expect, it, vi } from "vitest";

/*
 * One request renders the workspace layout and its page. Both need the
 * session and the member's workspaces; they read each once per request
 * (React `cache`, which Next.js scopes to the request). Outside Next.js,
 * React's `cache` passes every call through, so this test stands in a
 * request's cache for it: one store per test, as Next.js keeps one per
 * request.
 */
const request = vi.hoisted(() => ({
  store: new Map<unknown, { args: unknown[]; value: unknown }[]>(),
}));
vi.mock("react", async (original) => {
  const react = await original<typeof import("react")>();
  const cache =
    <A extends unknown[], R>(fn: (...args: A) => R) =>
    (...args: A): R => {
      const entries = request.store.get(fn) ?? [];
      request.store.set(fn, entries);
      const hit = entries.find(
        (entry) =>
          entry.args.length === args.length &&
          entry.args.every((arg, i) => Object.is(arg, args[i])),
      );
      if (hit) return hit.value as R;
      const value = fn(...args);
      entries.push({ args, value });
      return value;
    };
  return { ...react, default: { ...react, cache }, cache };
});

const W = "11111111-1111-4111-8111-111111111111";
const C = "33333333-3333-4333-8333-333333333333";

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: "better-auth.session_token=t" }),
  cookies: async () => ({ get: () => undefined }),
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
}));
vi.mock("@/lib/current-user", () => ({ getCurrentMe: async () => null }));
vi.mock("@/lib/i18n/server", async () => {
  const { webTranslator } = await import("@/lib/i18n/catalogs");
  return {
    getLocale: async () => "en",
    getT: async (namespace: string) => webTranslator("en", namespace as never),
  };
});

/** The session check, a real fetch of lib/session.ts. */
const sessionChecks = vi.fn(
  async () =>
    new Response(
      JSON.stringify({ user: { id: "u", email: "a@example.com", name: "A" } }),
      { status: 200, headers: { "content-type": "application/json" } },
    ),
);
vi.stubGlobal("fetch", sessionChecks);

const reads = vi.hoisted(() => ({
  listWorkspaces: vi.fn(async () => ({
    workspaces: [{ id: W, name: "W", role: "owner", activeProjectId: null }],
  })),
}));
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  listWorkspaces: reads.listWorkspaces,
  listConnections: async () => ({ connections: [] }),
  listProjects: async () => ({ projects: [] }),
  listConnectors: async () => ({ connectors: [] }),
  listWorkspaceSyncRuns: async () => ({
    runs: [],
    total: 0,
    page: 1,
    pageSize: 25,
    summary: {
      since: "2026-12-13T00:00:00.000Z",
      runs: 0,
      succeeded: 0,
      failed: 0,
      running: 0,
      failingConnections: 0,
    },
  }),
  getConnection: async () => null,
}));

import WorkspaceLayout from "./layout";
import ConnectionPage, {
  generateMetadata as connectionMetadata,
} from "./connections/[connectionId]/page";
import SyncHealthPage from "./sync/page";

beforeEach(() => {
  request.store = new Map();
  sessionChecks.mockClear();
  reads.listWorkspaces.mockClear();
});

const params = () => Promise.resolve({ workspaceId: W });
const connectionParams = () =>
  Promise.resolve({ workspaceId: W, connectionId: C });

describe("one request of a workspace page", () => {
  it("Sync health: the layout and the page check the session and list the workspaces once", async () => {
    await WorkspaceLayout({ params: params(), children: null });
    await SyncHealthPage({
      params: params(),
      searchParams: Promise.resolve({}),
    });
    expect(sessionChecks).toHaveBeenCalledTimes(1);
    expect(reads.listWorkspaces).toHaveBeenCalledTimes(1);
  });

  it("a source's page (refreshed every 5 s while it waits for a sync): once each, metadata included", async () => {
    await WorkspaceLayout({ params: params(), children: null });
    await connectionMetadata({
      params: connectionParams(),
      searchParams: Promise.resolve({}),
    });
    // The API gives this member no such connection: not found, after the
    // same two reads.
    await expect(
      ConnectionPage({
        params: connectionParams(),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(sessionChecks).toHaveBeenCalledTimes(1);
    expect(reads.listWorkspaces).toHaveBeenCalledTimes(1);
  });

  it("a new request reads both again", async () => {
    await WorkspaceLayout({ params: params(), children: null });
    request.store = new Map();
    await WorkspaceLayout({ params: params(), children: null });
    expect(sessionChecks).toHaveBeenCalledTimes(2);
    expect(reads.listWorkspaces).toHaveBeenCalledTimes(2);
  });
});
