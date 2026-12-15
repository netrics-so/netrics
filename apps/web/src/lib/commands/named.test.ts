import { describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api";

import {
  loadNamedThings,
  namedCommands,
  NO_NAMED_THINGS,
  type NamedContext,
  type NamedFetchers,
} from "./named";

const W = "w1";
const NOW = Date.parse("2026-12-07T12:00:00Z");

function context(more: Omit<Partial<NamedContext>, "actions"> = {}) {
  const actions = { navigate: vi.fn(), switchProject: vi.fn() };
  return {
    workspaceId: W,
    things: {
      dashboards: [
        { id: "d1", name: "Revenue overview", projectId: "p1" },
        { id: "d2", name: "Store", projectId: null },
      ],
      sources: [{ id: "s1", name: "Payments", connectorName: "Stripe" }],
      screens: [
        {
          id: "t1",
          name: "Lobby",
          lastSeenAt: "2026-12-07T11:58:00Z",
          revokedAt: null,
        },
        { id: "t2", name: "Old", lastSeenAt: null, revokedAt: null },
        {
          id: "t3",
          name: "Gone",
          lastSeenAt: null,
          revokedAt: "2026-12-01T00:00:00Z",
        },
      ],
      goals: [{ id: "g1", name: "1000 subscribers" }],
      people: [
        {
          userId: "u1",
          displayName: "Ada Example",
          email: "ada@example.com",
          role: "admin" as const,
        },
      ],
    },
    projects: [{ id: "p1", name: "Marketing" }],
    activeProjectId: "p1",
    workspaces: [
      { id: W, name: "This one" },
      { id: "w2", name: "Other" },
    ],
    labels: {
      allProjects: "All projects",
      activeProject: "Active",
      online: "Online",
      offline: "Offline",
      role: (role: string) => `role ${role}`,
    },
    actions,
    now: NOW,
    ...more,
  } satisfies NamedContext;
}

const rows = (ctx: NamedContext) =>
  namedCommands(ctx).map(({ id, group, label, hint }) =>
    [group, id, label, hint ?? ""].join(" | "),
  );

describe("namedCommands", () => {
  it("lists each named thing in its group, revoked screens and the current workspace left out", () => {
    expect(rows(context())).toEqual([
      "dashboards | dashboard:d1 | Revenue overview | Marketing",
      "dashboards | dashboard:d2 | Store | ",
      "sources | source:s1 | Payments | Stripe",
      "screens | screen:t1 | Lobby | Online",
      "screens | screen:t2 | Old | Offline",
      "goals | goal:g1 | 1000 subscribers | ",
      "people | person:u1 | Ada Example | role admin",
      "projects | project:all | All projects | ",
      "projects | project:p1 | Marketing | Active",
      "workspaces | workspace:w2 | Other | ",
    ]);
  });

  it("finds people by email", () => {
    const person = namedCommands(context()).find((c) => c.id === "person:u1");
    expect(person?.keywords).toEqual(["ada@example.com"]);
  });

  it("opens each thing where it lives, and switches projects", () => {
    const ctx = context();
    const commands = namedCommands(ctx);
    const run = (id: string) => {
      commands.find((c) => c.id === id)!.run();
      return ctx.actions.navigate.mock.lastCall?.[0];
    };
    expect(run("dashboard:d1")).toBe(`/workspaces/${W}/dashboards/d1`);
    expect(run("source:s1")).toBe(`/workspaces/${W}/connections/s1`);
    expect(run("screen:t1")).toBe(`/workspaces/${W}/screens`);
    expect(run("goal:g1")).toBe(`/workspaces/${W}/goals?goal=g1`);
    expect(run("person:u1")).toBe(`/workspaces/${W}/team`);
    expect(run("workspace:w2")).toBe(`/workspaces/w2`);
    commands.find((c) => c.id === "project:all")!.run();
    expect(ctx.actions.switchProject).toHaveBeenLastCalledWith(
      null,
      "All projects",
    );
    commands.find((c) => c.id === "project:p1")!.run();
    expect(ctx.actions.switchProject).toHaveBeenLastCalledWith(
      "p1",
      "Marketing",
    );
  });

  it("has no projects group without projects", () => {
    expect(
      namedCommands(context({ projects: [] })).some(
        (c) => c.group === "projects",
      ),
    ).toBe(false);
  });
});

function fetchers(overrides: Partial<NamedFetchers> = {}): NamedFetchers {
  return {
    dashboards: vi.fn(async () => [{ id: "d", name: "D", projectId: null }]),
    sources: vi.fn(async () => [{ id: "s", name: "S", connectorName: "C" }]),
    screens: vi.fn(async () => [
      { id: "t", name: "T", lastSeenAt: null, revokedAt: null },
    ]),
    goals: vi.fn(async () => [{ id: "g", name: "G" }]),
    people: vi.fn(async () => [
      { userId: "u", displayName: "U", email: "u@example.com", role: "viewer" },
    ]),
    ...overrides,
  } as NamedFetchers;
}

describe("loadNamedThings", () => {
  it("loads every list the member may read", async () => {
    const f = fetchers();
    const { things, failed } = await loadNamedThings(
      W,
      { viewDevices: true },
      f,
    );
    expect(failed).toBe(false);
    expect(things.screens).toHaveLength(1);
    expect(f.screens).toHaveBeenCalledWith(W);
  });

  it("never asks for screens without viewDevices", async () => {
    const f = fetchers();
    const { things } = await loadNamedThings(W, { viewDevices: false }, f);
    expect(f.screens).not.toHaveBeenCalled();
    expect(things.screens).toEqual([]);
  });

  it("keeps what loaded and says so when a list fails", async () => {
    const f = fetchers({
      sources: vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      }),
    });
    const { things, failed } = await loadNamedThings(
      W,
      { viewDevices: true },
      f,
    );
    expect(failed).toBe(true);
    expect(things.sources).toEqual([]);
    expect(things.dashboards).toHaveLength(1);
  });

  it("does not count a refusal (403) as a failure", async () => {
    const f = fetchers({
      people: vi.fn(async () => {
        throw new ApiError(403, "forbidden");
      }),
    });
    const { things, failed } = await loadNamedThings(
      W,
      { viewDevices: true },
      f,
    );
    expect(failed).toBe(false);
    expect(things.people).toEqual([]);
  });

  it("starts from nothing", () => {
    expect(NO_NAMED_THINGS).toEqual({
      dashboards: [],
      sources: [],
      screens: [],
      goals: [],
      people: [],
    });
  });
});
