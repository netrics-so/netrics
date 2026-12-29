// @vitest-environment jsdom
import { act, type ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { dashboardsEn } from "@/messages/dashboards/en";

import type { InstallRow } from "./install-rows";

/*
 * The Templates index shows at most one Banner (packages/ui): the
 * installs that need the person come first; what could not be read is
 * one info Banner naming each part, or, under the attention Banner, one
 * quiet line.
 */

const W = "11111111-1111-4111-8111-111111111111";
const t = dashboardsEn.templatesPage;

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh }),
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
    membership: { id: W, name: "Acme", role: "owner", activeProjectId: null },
  }),
}));
const reads = vi.hoisted(() => ({
  unread: [] as ("stores" | "developer")[],
  sources: true,
  rows: [] as unknown[],
}));
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  loadTemplateInstalls: async () => ({ installs: [], unread: reads.unread }),
  listConnections: async () => {
    if (!reads.sources) throw new Error("down");
    return { connections: [] };
  },
}));
vi.mock("./install-rows", async (original) => ({
  ...(await original<typeof import("./install-rows")>()),
  installRows: () => reads.rows,
}));

const GAMES: InstallRow = {
  requestId: "r1",
  name: "Games",
  template: "stores",
  dashboards: 1,
  status: "update",
  href: `/workspaces/${W}/dashboards/stores?install=r1`,
  updateAction: "review",
  updateHref: `/workspaces/${W}/dashboards/stores/updates/r1`,
  dashboardHref: `/workspaces/${W}/dashboards/d1`,
};

const { default: TemplatesPage } = await import("./page");

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  reads.unread = [];
  reads.sources = true;
  reads.rows = [];
  refresh.mockReset();
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
});

async function render() {
  const page = (await TemplatesPage({
    params: Promise.resolve({ workspaceId: W }),
  })) as ReactElement;
  ({ unmount } = await mountI18n(page));
}
const banners = () => [
  ...document.querySelectorAll<HTMLElement>('[data-slot="banner"]'),
];

describe("Templates: one Banner", () => {
  it("nothing read: one info Banner names the sources and both install lists, with one Try again", async () => {
    reads.sources = false;
    reads.unread = ["stores", "developer"];
    await render();
    expect(banners()).toHaveLength(1);
    const text = banners()[0]!.textContent ?? "";
    for (const part of [t.unread.sources, t.unread.stores, t.unread.developer])
      expect(text.toLowerCase()).toContain(part.toLowerCase());
    const retry = [...banners()[0]!.querySelectorAll("button")].filter(
      (button) => button.textContent === t.retry,
    );
    expect(retry).toHaveLength(1);
    await act(async () => retry[0]!.click());
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("an install that needs the person and an unread list: the attention Banner first, the unread list one quiet line", async () => {
    reads.rows = [GAMES];
    reads.unread = ["developer"];
    reads.sources = false;
    await render();
    expect(banners()).toHaveLength(1);
    expect(banners()[0]!.dataset.testid).toBe("install-attention");
    const line = document.querySelector(
      '[data-testid="templates-unread-line"]',
    );
    expect(line?.getAttribute("role")).toBe("status");
    expect(line?.textContent?.toLowerCase()).toContain(
      t.unread.developer.toLowerCase(),
    );
  });
});
