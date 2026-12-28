import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { dashboardUnread } from "./unread";

/*
 * The Studio's server reads (spec "States"). React's `cache()` memoises
 * only inside a server request (the `react-server` build); here it would
 * pass calls through, so the once-per-request read is the journey's and
 * the hand check's to prove. What is pinned here: both reads are
 * module-level cache() wrappers (so the layout and the page share one
 * memo), the gate's answers, and which list may fail without failing the
 * page (Review Focus 5).
 */

const wrapped = vi.hoisted(() => [] as Array<(...args: never[]) => unknown>);
vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    cache: <T extends (...args: never[]) => unknown>(fn: T): T => {
      const wrapper = ((...args: never[]) => fn(...args)) as T;
      wrapped.push(wrapper);
      return wrapper;
    },
  };
});

const api = vi.hoisted(() => ({
  listWorkspaces: vi.fn(),
  getDashboard: vi.fn(),
  listWorkspaceMetrics: vi.fn(),
  listConnections: vi.fn(),
  getWorkspace: vi.fn(),
  listThemes: vi.fn(),
  listImages: vi.fn(),
  listDashboards: vi.fn(),
  listProjects: vi.fn(),
  listDevices: vi.fn(),
  getCurrencyConversion: vi.fn(),
  listGoals: vi.fn(),
  listTemplateInstalls: vi.fn(),
  listConnectors: vi.fn(),
}));
vi.mock("@/lib/api", () => api);
vi.mock("@/lib/session", () => ({
  requireSession: async () => ({ forwarded: new Headers() }),
}));
const navigation = vi.hoisted(() => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  redirect: vi.fn((to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  }),
}));
vi.mock("next/navigation", () => navigation);

const load = await import("./load");

const D1 = "00000000-0000-4000-8000-000000000001";

const member = (role: string) => ({
  workspaces: [{ id: "w1", name: "W", role, activeProjectId: null }],
});
const dashboard = { dashboard: { id: D1, name: "Sales", archivedAt: null } };

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset();
  api.listWorkspaceMetrics.mockResolvedValue({ metrics: [] });
  api.listConnections.mockResolvedValue({ connections: [] });
  api.getWorkspace.mockResolvedValue({
    workspace: { timeZone: "Europe/Berlin", displayCurrency: "EUR" },
  });
  api.listThemes.mockResolvedValue({ builtins: [], themes: [] });
  api.listImages.mockResolvedValue({ images: [] });
  api.listDashboards.mockResolvedValue({ dashboards: [] });
  api.listProjects.mockResolvedValue({ projects: [] });
  api.listDevices.mockResolvedValue({ devices: [] });
  api.getCurrencyConversion.mockResolvedValue({
    enabled: true,
    currencies: ["EUR", "USD"],
  });
  api.listGoals.mockResolvedValue({ goals: [] });
  api.listTemplateInstalls.mockResolvedValue({ installs: [] });
  api.listConnectors.mockResolvedValue({ connectors: [] });
});

describe("the Studio's reads", () => {
  it("loadStudioDashboard and loadStudioMembership are module-level cache() wrappers", async () => {
    expect(wrapped).toContain(load.loadStudioMembership);
    expect(wrapped).toContain(load.loadStudioDashboard);
    api.listWorkspaces.mockResolvedValue(member("editor"));
    api.getDashboard.mockResolvedValue(dashboard);
    await expect(load.loadStudioMembership("w1")).resolves.toMatchObject({
      role: "editor",
    });
    await expect(load.loadStudioMembership("w2")).resolves.toBe(null);
    await expect(load.loadStudioDashboard("w1", D1)).resolves.toBe(dashboard);
  });

  it("an id that is not a UUID is an unknown dashboard, not a failed read", async () => {
    api.listWorkspaces.mockResolvedValue(member("owner"));
    await expect(load.loadStudioDashboard("w1", "foo")).resolves.toBe(null);
    expect(api.getDashboard).not.toHaveBeenCalled();
    await expect(load.openStudio("w1", "foo")).rejects.toThrow(
      "NEXT_NOT_FOUND",
    );
  });

  it("answers not found for an unknown dashboard and for a non-member", async () => {
    api.listWorkspaces.mockResolvedValue(member("owner"));
    api.getDashboard.mockResolvedValue(null);
    await expect(load.openStudio("w1", D1)).rejects.toThrow("NEXT_NOT_FOUND");
    api.getDashboard.mockResolvedValue(dashboard);
    await expect(load.openStudio("w2", D1)).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("sends a role without dashboards:update to the dashboard page", async () => {
    api.listWorkspaces.mockResolvedValue(member("viewer"));
    api.getDashboard.mockResolvedValue(dashboard);
    await expect(load.openStudio("w1", D1)).rejects.toThrow(
      `NEXT_REDIRECT /workspaces/w1/dashboards/${D1}`,
    );
  });

  it("marks a failed read of the dashboard, so the error state leads to Dashboards", async () => {
    api.listWorkspaces.mockResolvedValue(member("owner"));
    api.getDashboard.mockRejectedValue(new Error("api down"));
    const thrown = await load.openStudio("w1", D1).catch((error) => error);
    expect(thrown).toBeInstanceOf(Error);
    expect((thrown as { digest: string }).digest).toMatch(/^studio-unread-/);
    expect((thrown as Error).cause).toEqual(new Error("api down"));
  });

  it("sends an archived original to its read-only path", async () => {
    api.listWorkspaces.mockResolvedValue(member("owner"));
    api.getDashboard.mockResolvedValue({
      dashboard: { ...dashboard.dashboard, archivedAt: "2026-12-14T10:00:00Z" },
    });
    await expect(load.openStudio("w1", D1)).rejects.toThrow(
      `NEXT_REDIRECT /workspaces/w1/dashboards/${D1}`,
    );
  });

  it("opens the Studio for an editor", async () => {
    api.listWorkspaces.mockResolvedValue(member("editor"));
    api.getDashboard.mockResolvedValue(dashboard);
    await expect(load.openStudio("w1", D1)).resolves.toEqual({
      membership: member("editor").workspaces[0],
      dashboard,
    });
  });
});

describe("the page's lists (Review Focus 5)", () => {
  const read = (devices = true) =>
    load.loadStudioLists(new Headers(), "w1", devices);

  it("an essential list failing fails the page: the themes", async () => {
    api.listThemes.mockRejectedValue(new Error("themes down"));
    await expect(read()).rejects.toThrow("themes down");
  });

  it.each([
    ["listWorkspaceMetrics"],
    ["listConnections"],
    ["getWorkspace"],
    ["listImages"],
  ] as const)("an essential list failing fails the page: %s", async (name) => {
    api[name].mockRejectedValue(new Error(`${name} down`));
    await expect(read()).rejects.toThrow(`${name} down`);
  });

  it("each failed list read gets its own reference", async () => {
    const reads = [
      ["listWorkspaceMetrics", "metrics"],
      ["listConnections", "connections"],
      ["getWorkspace", "workspace"],
      ["listThemes", "themes"],
      ["listImages", "images"],
    ] as const;
    const digests: string[] = [];
    for (const [name, read] of reads) {
      const cause = new Error(`${name} down: workspace w1`);
      api[name].mockRejectedValueOnce(cause);
      const thrown = (await load
        .loadStudioLists(new Headers(), "w1", true)
        .catch((error: unknown) => error)) as Error & { digest?: string };
      // The read's own error, with its message for the server's log.
      expect(thrown).toBe(cause);
      // The read's name and a random part, nothing of the workspace or
      // the error's message; never the mark of an unread dashboard.
      expect(thrown.digest).toMatch(
        new RegExp(`^studio-list-${read}-[0-9a-z]{10}$`),
      );
      expect(dashboardUnread(thrown.digest)).toBe(false);
      digests.push(thrown.digest!);
    }
    // The same read failing twice: two references.
    api.listThemes.mockRejectedValueOnce(new Error("themes down"));
    const again = (await read().catch((error: unknown) => error)) as {
      digest?: string;
    };
    expect(again.digest).toMatch(/^studio-list-themes-/);
    digests.push(again.digest!);
    expect(new Set(digests).size).toBe(digests.length);
  });

  it("a failed list read that is not an Error is wrapped and marked", async () => {
    api.listImages.mockRejectedValue("images down");
    const thrown = (await read().catch((error: unknown) => error)) as Error & {
      digest?: string;
    };
    expect(thrown).toBeInstanceOf(Error);
    expect(thrown.cause).toBe("images down");
    expect(thrown.digest).toMatch(/^studio-list-images-[0-9a-z]{10}$/);
  });

  it("a failed list read that Next already marked passes through unchanged", async () => {
    const redirect = Object.assign(new Error("NEXT_REDIRECT"), {
      digest: "NEXT_REDIRECT;replace;/login;307;",
    });
    api.listThemes.mockRejectedValue(redirect);
    await expect(read()).rejects.toBe(redirect);
  });

  it("a degradable list failing is null and the page goes on: the goals", async () => {
    api.listGoals.mockRejectedValue(new Error("goals down"));
    const lists = await read();
    expect(lists.goals).toBe(null);
    expect(lists.projects).toEqual([]);
  });

  it("every degradable list failing at once still opens the Studio", async () => {
    for (const name of [
      "listProjects",
      "listDevices",
      "getCurrencyConversion",
      "listGoals",
      "listTemplateInstalls",
      "listConnectors",
    ] as const)
      api[name].mockRejectedValue(new Error(`${name} down`));
    const lists = await read();
    expect(lists).toMatchObject({
      projects: null,
      devices: null,
      convertible: null,
      goals: null,
      storeInstalls: null,
      connectors: [],
    });
    expect(lists.workspace?.timeZone).toBe("Europe/Berlin");
  });

  it("does not read the dashboards list: Show on screens reads its own names", async () => {
    api.listDashboards.mockRejectedValue(new Error("dashboards down"));
    await expect(read()).resolves.toBeDefined();
    expect(api.listDashboards).not.toHaveBeenCalled();
  });

  it("reads devices only with devices:manage", async () => {
    const lists = await read(false);
    expect(api.listDevices).not.toHaveBeenCalled();
    expect(lists.devices).toBe(null);
  });

  it("offers no converted currency when conversion is off", async () => {
    api.getCurrencyConversion.mockResolvedValue({
      enabled: false,
      currencies: ["EUR"],
    });
    expect((await read()).convertible).toEqual([]);
  });
});

/*
 * The once-per-request read holds only while the gate and the page both
 * read through `openStudio` (the cached wrappers). A page or layout that
 * read the dashboard or the workspaces itself would read twice. The HTTP
 * count is measured by hand (a server read never passes the browser, so a
 * journey cannot count it; see the PR).
 */
describe("the Studio's route reads through the cached wrappers", () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const source = (file: string) => readFileSync(join(here, file), "utf8");

  it.each(["(editor)/layout.tsx", "(editor)/page.tsx"])(
    "%s calls openStudio and reads neither the dashboard nor the workspaces itself",
    (file) => {
      const text = source(file);
      expect(text).toMatch(/\bopenStudio\(/);
      expect(text).not.toMatch(/\b(getDashboard|listWorkspaces)\b/);
    },
  );

  it("the page's lists read neither the dashboard nor the workspaces", () => {
    const text = source("load.ts");
    const lists = text.slice(
      text.indexOf("export async function loadStudioLists"),
    );
    expect(lists).not.toMatch(/\b(getDashboard|listWorkspaces)\(/);
  });
});
