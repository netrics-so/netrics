import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import StudioCanvasHarnessPage from "./page";

const reads = vi.hoisted(() => ({ session: 0, dashboard: true }));

vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("@/lib/session", () => ({
  requireSession: async () => {
    reads.session += 1;
    return { forwarded: new Headers() };
  },
}));
vi.mock("@/lib/api", () => ({
  listWorkspaces: async () => ({
    workspaces: [{ id: "w1", role: "owner", activeProjectId: null }],
  }),
  getDashboard: async () =>
    reads.dashboard ? { dashboard: { id: "d1", slides: [] } } : null,
  getWorkspace: async () => ({ workspace: { timeZone: "Europe/Berlin" } }),
  listWorkspaceMetrics: async () => ({ metrics: [] }),
  listConnections: async () => ({ connections: [] }),
  listConnectors: async () => ({ connectors: [] }),
  listThemes: async () => ({ builtins: [], themes: [] }),
  listImages: async () => ({ images: [] }),
}));
vi.mock("./studio-canvas-harness", () => ({
  StudioCanvasHarness: () => null,
}));

const QUERY = { workspace: "w1", dashboard: "d1", box: "values" };
const open = (query: Record<string, string | string[] | undefined> = QUERY) =>
  StudioCanvasHarnessPage({ searchParams: Promise.resolve(query) });

beforeEach(() => {
  reads.session = 0;
  reads.dashboard = true;
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("/gallery/studio-canvas", () => {
  it("without NETRICS_VISUAL_HARNESS=on the page is not found", async () => {
    for (const value of [undefined, "", "off", "true", "1", "ON"]) {
      vi.stubEnv("NETRICS_VISUAL_HARNESS", value);
      await expect(open()).rejects.toThrow("NEXT_NOT_FOUND");
    }
    // Not even the session is read: production answers as for any
    // unknown address.
    expect(reads.session).toBe(0);
  });

  it("with the harness on, renders a known box of a readable dashboard", async () => {
    vi.stubEnv("NETRICS_VISUAL_HARNESS", "on");
    const element = await open();
    expect(element.props).toMatchObject({
      workspaceId: "w1",
      box: "values",
      timeZone: "Europe/Berlin",
    });
  });

  it("with the harness on, an unknown box or dashboard is not found", async () => {
    vi.stubEnv("NETRICS_VISUAL_HARNESS", "on");
    await expect(open({ ...QUERY, box: "phone" })).rejects.toThrow(
      "NEXT_NOT_FOUND",
    );
    await expect(open({ ...QUERY, workspace: "w2" })).rejects.toThrow(
      "NEXT_NOT_FOUND",
    );
    reads.dashboard = false;
    await expect(open()).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
