import { beforeEach, describe, expect, it, vi } from "vitest";

import { renderI18n } from "@/lib/i18n/test-render";

/*
 * The Overview's server page on mocked lists: what it reads (the active
 * project's lists, never the workspace's sources unscoped), and that a
 * list that cannot be read is said in its place while the rest stays.
 */

const W = "11111111-1111-4111-8111-111111111111";
const P = "22222222-2222-4222-8222-222222222222";
const NOW = Date.parse("2026-12-20T12:00:00.000Z");
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
  usePathname: () => `/workspaces/${W}`,
  useSearchParams: () => new URLSearchParams(),
}));
const jar = vi.hoisted(() => ({ getStarted: undefined as string | undefined }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "netrics_get_started" && jar.getStarted !== undefined
        ? { name, value: jar.getStarted }
        : undefined,
  }),
}));

vi.mock("@/lib/i18n/server", async () => {
  const { webTranslator } = await import("@/lib/i18n/catalogs");
  return {
    getLocale: async () => "en",
    getT: async (namespace: string) => webTranslator("en", namespace as never),
  };
});

const state = vi.hoisted(() => ({
  role: "owner" as string,
  activeProjectId: null as string | null,
  devicesFail: false,
}));

vi.mock("@/lib/membership", () => ({
  requireMembership: async () => ({
    forwarded: new Headers(),
    user: { id: "u", name: "A", email: "a@example.com" },
    workspaces: [],
    membership: {
      id: W,
      name: "Northwind",
      role: state.role,
      activeProjectId: state.activeProjectId,
    },
  }),
}));

/** A dashboard as listDashboards answers it. */
function dashboard(id: string, name: string, updatedMinutesAgo: number) {
  return {
    id,
    name,
    projectId: P,
    slideCount: 1,
    widgetCount: 0,
    screenCount: 0,
    archivedAt: null,
    updatedAt: ago(updatedMinutesAgo),
    createdAt: ago(1000),
    primaryFormat: "16x9",
    accent: "#ff5a1f",
    theme: { builtin: null, name: "Signal" },
    preview: {
      background: "#111111",
      surface: "#222222",
      border: "#333333",
      widgets: [],
    },
  };
}

/** A screen as listDevices answers it. */
function device(
  id: string,
  name: string,
  dashboardId: string | null,
  seenMinutesAgo: number,
) {
  return {
    id,
    name,
    platform: "tvos",
    dashboardId,
    lastSeenAt: ago(seenMinutesAgo),
    revokedAt: null,
    heartbeat: null,
    screen: null,
    rotation: 0,
    scope: null,
  };
}

const api = vi.hoisted(() => ({
  listConnections: vi.fn(),
  listDashboards: vi.fn(),
  listDevices: vi.fn(),
  listProjects: vi.fn(),
  loadTemplateInstalls: vi.fn(),
}));
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  ...api,
}));

import OverviewPage from "./page";

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  state.role = "owner";
  state.activeProjectId = P;
  state.devicesFail = false;
  jar.getStarted = undefined;
  api.listProjects.mockResolvedValue({
    projects: [{ id: P, name: "Mobile apps", archivedAt: null }],
  });
  api.listDashboards.mockResolvedValue({
    dashboards: [dashboard("d-1", "Lobby", 5), dashboard("d-2", "Sales", 120)],
  });
  api.loadTemplateInstalls.mockResolvedValue({ installs: [], unread: [] });
  api.listDevices.mockImplementation(async () => {
    if (state.devicesFail) throw new Error("upstream down");
    return {
      devices: [
        device("s-1", "Lobby TV", "d-1", 1),
        device("s-2", "Wall in another project", "d-other", 1),
        device("s-3", "Spare TV", null, 1),
      ],
    };
  });
  api.listConnections.mockResolvedValue({ connections: [] });
});

async function render(query: Record<string, string> = {}) {
  return renderI18n(
    await OverviewPage({
      params: Promise.resolve({ workspaceId: W }),
      searchParams: Promise.resolve(query),
    }),
  );
}

/** A source of the project whose sign-in failed (needs attention). */
const failing = {
  id: "c-1",
  name: "Railway apps",
  setupPending: false,
  state: { health: "auth_failed", failedSyncs: 0 },
};

describe("the Overview page", () => {
  it("reads the active project's sources and dashboards; the workspace's sources only for Get started", async () => {
    await render();
    expect(api.listConnections).toHaveBeenCalledTimes(2);
    expect(api.listConnections.mock.calls[0]![2]).toEqual({ project: P });
    // Step 1 and "Explore with demo data" read what the project's
    // dashboards can read and the workspace's demo data.
    expect(api.listConnections.mock.calls[1]![2]).toEqual({ project: "all" });
    expect(api.listDashboards.mock.calls[0]![2]).toMatchObject({
      project: P,
    });
  });

  it("names the role capitalised in its header line, as Team and Settings do (#1398)", async () => {
    const html = await render();
    expect(html).toMatch(/ · Your role: Owner</);
    expect(html).not.toContain("Your role: owner");
  });

  it("with a project, lists only the screens that show its dashboards", async () => {
    const html = await render();
    expect(html).toContain("Lobby TV");
    expect(html).not.toContain("Wall in another project");
    expect(html).not.toContain("Spare TV");
    expect(html).toContain("1 of 1 online");
  });

  /** How often `needle` occurs in `html`. */
  const count = (html: string, needle: string) => html.split(needle).length - 1;

  it("one list that cannot be read: one notice with one Try again, a quiet line in its place, the rest stays", async () => {
    state.devicesFail = true;
    const html = await render();
    expect(count(html, "Part of this page could not load")).toBe(1);
    expect(count(html, "Try again")).toBe(1);
    expect(count(html, 'data-slot="banner"')).toBe(1);
    expect(html).toContain('data-testid="overview-screens-failed"');
    // The dashboards and the sources are still there.
    expect(html).toContain("Recently changed");
    expect(html).toContain("Lobby");
    expect(html).toContain("No sources yet");
  });

  it("every list that cannot be read: still one notice and one Try again", async () => {
    state.devicesFail = true;
    api.listDashboards.mockRejectedValue(new Error("upstream down"));
    api.listConnections.mockRejectedValue(new Error("upstream down"));
    const html = await render();
    expect(count(html, 'data-slot="banner"')).toBe(1);
    expect(count(html, "Try again")).toBe(1);
    expect(html).toContain('data-testid="overview-screens-failed"');
    expect(html).toContain('data-testid="overview-dashboards-failed"');
    // Each card says it in its chip.
    expect(count(html, "Could not load")).toBe(5);
  });

  it("a sign-in's outcome takes the Banner: a failed part carries its own Try again", async () => {
    state.devicesFail = true;
    // The outcome's banner itself is a QueryBanner, shown on the client.
    const html = await render({ oauth: "denied" });
    expect(html).not.toContain("Part of this page could not load");
    expect(count(html, "Try again")).toBe(1);
    expect(html).toMatch(/data-testid="overview-screens-failed"[^]*?Try again/);
  });

  it("sources that need attention keep their Banner when another list failed; the failed part has its own Try again", async () => {
    state.devicesFail = true;
    api.listConnections.mockResolvedValue({ connections: [failing] });
    const html = await render();
    expect(html).toContain("1 source in Mobile apps needs attention");
    expect(html).not.toContain("Part of this page could not load");
    expect(count(html, 'data-slot="banner"')).toBe(1);
    expect(html).toMatch(/data-testid="overview-screens-failed"[^]*?Try again/);
  });

  it("a sign-in's outcome and sources that cannot be read: their line under the cards has Try again", async () => {
    api.listConnections.mockRejectedValue(new Error("upstream down"));
    const html = await render({ oauth: "denied" });
    expect(html).toContain("Sources could not load");
    expect(count(html, "Try again")).toBe(1);
  });

  it("a project no screen shows: says so, not that the workspace has none", async () => {
    api.listDevices.mockResolvedValue({
      devices: [device("s-2", "Wall in another project", "d-other", 1)],
    });
    const html = await render();
    expect(html).toContain("No screen shows Mobile apps yet");
    expect(html).not.toContain("No screens yet");
  });

  it("a viewer: no actions, the hint with its Team link, no screens", async () => {
    state.role = "viewer";
    const html = await render();
    expect(api.listDevices).not.toHaveBeenCalled();
    expect(html).toContain('role="note"');
    expect(html).toContain(`href="/workspaces/${W}/team"`);
    expect(html).not.toContain("New dashboard");
    expect(html).not.toContain("Screens");
  });

  it("a project without dashboards gets Get started, its steps open for an owner", async () => {
    api.listDashboards.mockResolvedValue({ dashboards: [] });
    const html = await render();
    expect(html).toContain("Get started");
    expect(html).toContain("Mobile apps has no dashboard yet.");
    expect(html).not.toContain("Recently changed");
    expect(html).toContain(`href="/workspaces/${W}/dashboards?new=blank"`);
    expect(html).toContain(`href="/workspaces/${W}/screens?pair=1"`);
    // No demo data yet: the card offers it; nothing to hide.
    expect(html).toContain("Explore with demo data");
    expect(html).not.toContain("More for Get started");
  });

  it("without dashboards the card shows even when this browser hid it", async () => {
    api.listDashboards.mockResolvedValue({ dashboards: [] });
    jar.getStarted = W;
    const html = await render();
    expect(html).toContain('data-testid="get-started"');
  });

  /** A source of the project that syncs. */
  const real = {
    id: "c-2",
    name: "Uptime",
    connectorId: "http-check",
    projectId: P as string | null,
    setupPending: false,
    state: { health: "ok", failedSyncs: 0 },
  };
  const demo = { ...real, id: "c-3", name: "Demo data", connectorId: "demo" };

  it("dashboards but only demo data: Get started above the cards, step 1 open with its chip", async () => {
    api.listConnections.mockResolvedValue({ connections: [demo] });
    // Sales changed last: the pair link takes it.
    api.listDashboards.mockResolvedValue({
      dashboards: [
        dashboard("d-1", "Lobby", 120),
        dashboard("d-2", "Sales", 5),
      ],
    });
    const html = await render();
    expect(html).toContain('data-testid="get-started"');
    expect(html.indexOf('data-testid="get-started"')).toBeLessThan(
      html.indexOf('data-testid="overview-dashboards"'),
    );
    // The sections stay below it.
    expect(html).toContain("Recently changed");
    expect(html).toContain("Demo data added");
    // Three steps to …, not "has no dashboard yet": the project has some.
    expect(html).not.toContain("Mobile apps has no dashboard yet.");
    expect(html).toContain("Three steps to your first number on a screen.");
    // The demo is in: no action for it; the menu can hide the card.
    expect(html).not.toContain("Explore with demo data");
    expect(html).toContain("More for Get started");
    // Step 2 before a real source: blank; step 3 with the dashboard
    // changed last.
    expect(html).toContain(`href="/workspaces/${W}/dashboards?new=blank"`);
    expect(html).toContain(
      `href="/workspaces/${W}/screens?pair=1&amp;dashboard=d-2"`,
    );
  });

  it("a real source: step 2 opens one slide per connected source", async () => {
    api.listDashboards.mockResolvedValue({ dashboards: [] });
    api.listConnections.mockResolvedValue({ connections: [real] });
    const html = await render();
    expect(html).toContain(`href="/workspaces/${W}/dashboards?new=overview"`);
  });

  it("hidden in this browser: no card while the project has dashboards", async () => {
    api.listConnections.mockResolvedValue({ connections: [demo] });
    jar.getStarted = W;
    const html = await render();
    expect(html).not.toContain('data-testid="get-started"');
    expect(html).toContain("Recently changed");
  });

  it("another workspace hidden: the card still shows here", async () => {
    api.listConnections.mockResolvedValue({ connections: [demo] });
    jar.getStarted = "33333333-3333-4333-8333-333333333333";
    const html = await render();
    expect(html).toContain('data-testid="get-started"');
  });

  it("every step done: no card, the page as before", async () => {
    api.listConnections.mockResolvedValue({ connections: [real] });
    const html = await render();
    expect(html).not.toContain('data-testid="get-started"');
  });

  it("the sources could not be read: no card above the dashboards", async () => {
    api.listConnections.mockRejectedValue(new Error("upstream down"));
    const html = await render();
    expect(html).not.toContain('data-testid="get-started"');
  });

  it("the old ?disconnected= links still end on Sources", async () => {
    await expect(
      OverviewPage({
        params: Promise.resolve({ workspaceId: W }),
        searchParams: Promise.resolve({
          disconnected: "revoked",
          provider: "google",
        }),
      }),
    ).rejects.toThrow(
      `NEXT_REDIRECT /workspaces/${W}/sources?disconnected=revoked&provider=google`,
    );
  });
});

describe("Get started beyond the project's own sources", () => {
  const source = (
    id: string,
    connectorId: string,
    projectId: string | null,
  ) => ({
    id,
    name: id,
    connectorId,
    projectId,
    setupPending: false,
    state: { health: "ok", failedSyncs: 0 },
  });

  /** The project's list, and the workspace's (`project: "all"`). */
  function sources(
    project: ReturnType<typeof source>[],
    workspace: ReturnType<typeof source>[],
  ) {
    api.listConnections.mockImplementation(
      async (_h: unknown, _w: unknown, query: { project: string }) => ({
        connections: query.project === "all" ? workspace : project,
      }),
    );
  }

  it("an unassigned real source finishes step 1 in a project: no card above its dashboards", async () => {
    const shared = source("c-shared", "railway", null);
    sources([], [shared]);
    const html = await render();
    expect(html).not.toContain('data-testid="get-started"');
    // The Sources card still counts the project's own.
    expect(html).toContain("No sources yet");
  });

  it("a real source in reach: step 1 is done, no Explore (it was the source step's Skip)", async () => {
    api.listDashboards.mockResolvedValue({ dashboards: [] });
    sources([], [source("c-shared", "railway", null)]);
    const html = await render();
    expect(html).toContain('data-testid="get-started"');
    expect(html).not.toContain("Explore with demo data");
  });

  it("another project's real source does not count", async () => {
    sources(
      [],
      [source("c-other", "railway", "33333333-3333-4333-8333-333333333333")],
    );
    const html = await render();
    expect(html).toContain('data-testid="get-started"');
  });

  it("a dashboard on a screen ends the first run: no card, even without a source", async () => {
    sources([], []);
    api.listDashboards.mockResolvedValue({
      dashboards: [
        { ...dashboard("d-1", "Lobby", 5), screenCount: 1 },
        dashboard("d-2", "Sales", 120),
      ],
    });
    const html = await render();
    expect(html).not.toContain('data-testid="get-started"');
  });

  it("demo data unassigned and the project empty: step 1 has the chip, no Explore", async () => {
    api.listDashboards.mockResolvedValue({ dashboards: [] });
    sources([], [source("c-demo", "demo", null)]);
    const html = await render();
    expect(html).toContain('data-testid="get-started"');
    expect(html).toContain("Demo data added");
    expect(html).not.toContain("Explore with demo data");
  });

  it("demo data in another project: still no Explore (one copy per workspace)", async () => {
    api.listDashboards.mockResolvedValue({ dashboards: [] });
    sources(
      [],
      [source("c-demo", "demo", "33333333-3333-4333-8333-333333333333")],
    );
    const html = await render();
    expect(html).not.toContain("Explore with demo data");
    expect(html).not.toContain("Demo data added");
  });

  it("the workspace's list cannot be read: no card above the dashboards, no Explore", async () => {
    api.listConnections.mockImplementation(
      async (_h: unknown, _w: unknown, query: { project: string }) => {
        if (query.project === "all") throw new Error("upstream down");
        return { connections: [] };
      },
    );
    const html = await render();
    expect(html).not.toContain('data-testid="get-started"');
  });

  it("Hide's focus target: the first link card has the id the card moves the focus to", async () => {
    sources([], []);
    const html = await render();
    expect(html).toMatch(
      /id="overview-summary-first"[^>]*data-testid="overview-dashboards"|data-testid="overview-dashboards"[^>]*id="overview-summary-first"/,
    );
  });
});
