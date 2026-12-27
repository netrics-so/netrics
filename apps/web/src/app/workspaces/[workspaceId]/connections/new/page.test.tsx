import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/*
 * Add source's Done step names the project the new source is in. The
 * page reads the projects for that name only: a failed read leaves the
 * project unknown, never "No project", which may be false (#1458).
 */

const W = "11111111-1111-4111-8111-111111111111";
const C = "33333333-3333-4333-8333-333333333333";
const P = "22222222-2222-4222-8222-222222222222";

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
}));
vi.mock("@/lib/i18n/server", async () => {
  const { webTranslator } = await import("@/lib/i18n/catalogs");
  return {
    getT: async (namespace: string) => webTranslator("en", namespace as never),
  };
});
vi.mock("@/lib/route-access", () => ({
  requireRouteAccess: async () => ({
    allowed: true,
    forwarded: new Headers(),
    membership: { id: W, name: "Acme", role: "owner", activeProjectId: P },
  }),
}));

const reads = vi.hoisted(() => ({
  listProjects: vi.fn(),
  projectId: null as string | null,
}));
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  listConnectors: async () => ({ connectors: [] }),
  listConnections: async () => ({ connections: [] }),
  listCustomApiDefinitions: async () => ({ definitions: [] }),
  getConnection: async () => ({
    connection: { id: C, setupPending: false, projectId: reads.projectId },
  }),
  listProjects: reads.listProjects,
}));

const { ApiError } = await import("@/lib/api");
const { default: NewConnectionPage } = await import("./page");

type Page = ReactElement<{ connection: { project: unknown } | null }>;

async function done(): Promise<Page> {
  return (await NewConnectionPage({
    params: Promise.resolve({ workspaceId: W }),
    searchParams: Promise.resolve({ connection: C, step: "done" }),
  })) as Page;
}

beforeEach(() => {
  reads.listProjects.mockReset();
  reads.projectId = P;
});

describe("Add source's Done step: the new source's project", () => {
  it("a failed projects read leaves the project unknown, not none", async () => {
    reads.listProjects.mockRejectedValue(new ApiError(500, "request_failed"));
    expect((await done()).props.connection?.project).toBe("unknown");
  });

  it("without a project, none, read or not", async () => {
    reads.projectId = null;
    reads.listProjects.mockRejectedValue(new ApiError(500, "request_failed"));
    expect((await done()).props.connection?.project).toBe("none");
  });

  it("a read that works names it", async () => {
    reads.listProjects.mockResolvedValue({
      projects: [{ id: P, name: "Marketing", archivedAt: null }],
    });
    expect((await done()).props.connection?.project).toEqual({
      name: "Marketing",
    });
  });
});
