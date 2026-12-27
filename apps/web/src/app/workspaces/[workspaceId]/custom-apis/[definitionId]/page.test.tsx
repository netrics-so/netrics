// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { definitionFixture } from "@/components/custom-api/definition-fixture";
import { webTranslator } from "@/lib/i18n/catalogs";
import { mountI18n } from "@/lib/i18n/test-render";
import { customApiEn } from "@/messages/custom-api/en";
import { workspaceEn } from "@/messages/workspace/en";
import { allByRole, byRole, hasText, queryByRole } from "@/test/roles";

import ConnectCustomApiPage from "./connect/page";
import CustomApiPage from "./page";

const role = vi.hoisted(() => ({ current: "editor" }));
/** The connections of the Connections tab, as its endpoint lists them. */
const listed = vi.hoisted(() => ({
  connections: [] as { id: string; name: string; failedSyncs?: number }[],
}));
const definition = definitionFixture();
const workspaceConnections = vi.hoisted(() =>
  vi.fn(async () => ({ connections: [] })),
);

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({ workspaceId: "w1" }),
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
}));
vi.mock("@/lib/i18n/server", () => ({
  getT: async (namespace: string) => webTranslator("en", namespace as never),
}));
vi.mock("@/lib/session", () => ({
  requireSession: async () => ({ forwarded: new Headers() }),
}));
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  listWorkspaces: async () => ({
    workspaces: [{ id: "w1", role: role.current, activeProjectId: null }],
  }),
  getCustomApiDefinition: async () => ({ definition }),
  listProjects: async () => ({ projects: [] }),
  // The tab reads the definition's endpoint only (#1161).
  listConnections: workspaceConnections,
  listCustomApiDefinitionConnections: async () => ({
    connections: listed.connections.map(({ id, name, failedSyncs }) => ({
      id,
      name,
      version: 2,
      updateAvailable: false,
      setupPending: false,
      state: {
        health: "outage",
        authState: "outage",
        lastSuccessAt: "2026-12-12T10:00:00Z",
        rateLimitedUntil: null,
        ...(failedSyncs === undefined ? {} : { failedSyncs }),
      },
    })),
  }),
  listCustomApiVersions: async () => ({ versions: [], nextBefore: null }),
}));
// The builder itself is the legacy one until Tasks 21 to 23.
vi.mock("./builder-tab", () => ({
  BuilderTab: () => <div data-testid="builder">builder</div>,
}));

const en = customApiEn.customApi;

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  role.current = "editor";
  listed.connections = [];
  workspaceConnections.mockClear();
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
});

async function open(query: Record<string, string> = {}) {
  const page = await CustomApiPage({
    params: Promise.resolve({ workspaceId: "w1", definitionId: definition.id }),
    searchParams: Promise.resolve(query),
  });
  ({ unmount } = await mountI18n(page));
}

const builder = () => document.querySelector('[data-testid="builder"]');
const current = () =>
  allByRole("link", undefined, byRole("navigation", en.detail.tabsLabel)).find(
    (link) => link.getAttribute("aria-current") === "page",
  )?.textContent;

describe("a custom API's page", () => {
  it("?tab=nope → builder", async () => {
    await open({ tab: "nope" });
    expect(current()).toBe(en.detail.tabs.builder);
    expect(builder()).not.toBeNull();
  });

  it("a viewer's detail page shows the read-only summary and no builder", async () => {
    role.current = "viewer";
    await open();
    expect(builder()).toBeNull();
    expect(current()).toBe(en.detail.tabs.summary);
    expect(hasText(en.viewer.readOnly)).toBe(true);
    expect(hasText("https://api.example.test")).toBe(true);
    // No form, no secret.
    expect(allByRole("textbox")).toHaveLength(0);
    // Connect stays, disabled with the reason (header and pinned bar).
    for (const connect of allByRole("button", en.menu.connect))
      expect(connect.getAttribute("aria-disabled")).toBe("true");
    expect(queryByRole("link", en.menu.connect)).toBeNull();
  });

  it("shows the name, the version and Connect for an editor, the history on ?tab=history", async () => {
    await open({ tab: "history" });
    expect(byRole("heading", "Shop API")).not.toBeNull();
    expect(hasText("v2")).toBe(true);
    expect(current()).toBe(en.detail.tabs.history);
    expect(builder()).toBeNull();
    expect(allByRole("link", en.menu.connect)[0]?.getAttribute("href")).toBe(
      `/workspaces/w1/custom-apis/${definition.id}/connect`,
    );
  });

  it("Connections: a chip says one failed sync as the other admin pages do (#1193)", async () => {
    listed.connections = [
      { id: "c1", name: "Shop EU", failedSyncs: 1 },
      { id: "c2", name: "Shop US", failedSyncs: 2 },
      // An API without the count: as before.
      { id: "c3", name: "Shop UK" },
    ];
    await open({ tab: "connections" });
    const chipOf = (name: string) =>
      [...document.querySelectorAll("tr")]
        .find((row) => row.textContent?.includes(name))
        ?.querySelector('[data-slot="status-chip"]')?.textContent;
    const states = workspaceEn.health.states;
    expect(chipOf("Shop EU")).toBe(states.sync_failed);
    expect(chipOf("Shop US")).toBe(states.outage);
    expect(chipOf("Shop UK")).toBe(states.outage);
  });

  it("the tab reads the definition's endpoint", async () => {
    listed.connections = [{ id: "c1", name: "Shop EU" }];
    await open({ tab: "connections" });
    const row = [...document.querySelectorAll("tr")].find((each) =>
      each.textContent?.includes("Shop EU"),
    );
    // Status from the definition's endpoint, not the workspace's list.
    expect(row?.querySelector('[data-slot="status-chip"]')?.textContent).toBe(
      workspaceEn.health.states.outage,
    );
    expect(workspaceConnections).not.toHaveBeenCalled();
  });

  it("the connect page gives a viewer the no-access state", async () => {
    role.current = "viewer";
    const page = await ConnectCustomApiPage({
      params: Promise.resolve({
        workspaceId: "w1",
        definitionId: definition.id,
      }),
    });
    ({ unmount } = await mountI18n(page));
    expect(document.querySelector("h1")?.textContent).toBe(
      workspaceEn.workspace.routeStates.noAccessTitle,
    );
    expect(allByRole("textbox")).toHaveLength(0);
  });
});
