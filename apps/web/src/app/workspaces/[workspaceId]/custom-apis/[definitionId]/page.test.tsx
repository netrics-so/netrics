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
const definition = definitionFixture();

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
  listConnections: async () => ({ connections: [] }),
  listCustomApiDefinitionConnections: async () => ({ connections: [] }),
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
