// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DeveloperTemplateOptions } from "@netrics/contracts";

import { ApiError } from "@/lib/api";
import { mountI18n } from "@/lib/i18n/test-render";
import { dashboardsDe } from "@/messages/dashboards/de";
import { dashboardsEn } from "@/messages/dashboards/en";

import { DeveloperInstallWizard } from "./install-wizard";
import { storedInstallKey } from "./use-developer-install";

let search = "";
const readStoreTemplateInstalls = vi.fn();
const dashboardExists = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  readStoreTemplateInstalls: (...args: unknown[]) =>
    readStoreTemplateInstalls(...args) as unknown,
  dashboardExists: (...args: unknown[]) => dashboardExists(...args) as unknown,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
  useSearchParams: () => new URLSearchParams(search),
  usePathname: () => "/",
}));

const W = "00000000-0000-4000-8000-000000000001";
const SHOP = "00000000-0000-4000-8000-0000000000b1";
const PENDING = "00000000-0000-4000-8000-0000000000a2";
const options: DeveloperTemplateOptions = {
  connections: [
    {
      id: "00000000-0000-4000-8000-0000000000a1",
      name: "Railway team",
      connectorId: "railway",
      setupPending: false,
      projectId: SHOP,
      resources: [{ id: "rw-1", name: "shop-prod" }],
    },
    {
      id: PENDING,
      name: "PostHog EU",
      connectorId: "posthog",
      setupPending: true,
      projectId: null,
      resources: [],
    },
  ],
  projects: [{ id: SHOP, name: "Shop" }],
};
const many = (count: number): DeveloperTemplateOptions => ({
  connections: Array.from({ length: count }, (_, index) => ({
    id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    name: `Check ${index}`,
    connectorId: "http-check" as const,
    setupPending: false,
    projectId: null,
    resources: [],
  })),
  projects: [],
});
const mounted: { unmount(): Promise<void> }[] = [];
/** Mounted in a browser-like page, effects run: the page as it shows. */
const render = async (
  props: Partial<Parameters<typeof DeveloperInstallWizard>[0]> = {},
  locale: "en" | "de" = "en",
) => {
  while (mounted.length) await mounted.pop()!.unmount();
  mounted.push(
    await mountI18n(
      <DeveloperInstallWizard
        workspaceId={W}
        options={options}
        projectId={null}
        canAddSource
        canFixSources
        {...props}
      />,
      locale,
    ),
  );
  return document.body.innerHTML;
};
beforeEach(() => {
  window.sessionStorage.clear();
  readStoreTemplateInstalls.mockReset();
  readStoreTemplateInstalls.mockRejectedValue(new ApiError(503, "x"));
  dashboardExists.mockReset();
  dashboardExists.mockResolvedValue(true);
});
afterEach(async () => {
  while (mounted.length) await mounted.pop()!.unmount();
});
const checked = (html: string) =>
  [...html.matchAll(/<[^>]*role="checkbox"[^>]*>/g)].map((match) =>
    match[0].includes('aria-checked="true"'),
  );
const en = dashboardsEn.developerInstall;

describe("Developer Portfolio install wizard: Sources (moved from the form, #876)", () => {
  it("starts on Sources with every set-up source chosen and names each source's project", async () => {
    search = "";
    const html = await render();
    expect(html).toContain(en.title);
    expect(html).toContain(en.sources.title);
    expect(checked(html)).toEqual([true, false]);
    expect(html).toContain("Railway · 1 resource · Project: Shop");
    expect(html).toContain("PostHog · 0 resources · No project");
    // The unfinished source: its reason and its way to finish it.
    expect(html).toContain(en.sources.pendingReason);
    expect(html).toContain(`href="/workspaces/${W}/connections/${PENDING}"`);
    expect(html).toContain("Finish setting up PostHog EU");
    expect(html).toContain("1 chosen, at most 80.");
    expect(html).toContain(en.footer.continue);
    // The installs are listed on the Templates index, not here.
    expect(html).not.toContain("Your developer portfolios");
    expect(html).toContain(`href="/workspaces/${W}/templates"`);
  });

  it("a role that may not finish a source's setup gets no dead link", async () => {
    search = "";
    const html = await render({ canFixSources: false });
    expect(html).not.toContain(`/connections/${PENDING}`);
  });

  it("speaks German", async () => {
    search = "";
    const html = await render({}, "de");
    expect(html).toContain("Railway · 1 Ressource · Projekt: Shop");
    expect(html).toContain('value="Developer-Portfolio"');
    expect(html).toContain(dashboardsDe.developerInstall.footer.continue);
  });

  it("names the limit of 80 sources as the group's error and blocks Continue", async () => {
    search = "";
    expect(await render({ options: many(80) })).not.toContain(
      "Choose at most 80 sources",
    );
    const over = await render({ options: many(81) }, "de");
    expect(over).toContain("Wähle höchstens 80 Quellen");
    expect(over).toMatch(
      new RegExp(
        `<button[^>]*aria-disabled="true"[^>]*>(?:(?!</button>).)*${dashboardsDe.developerInstall.footer.continue}`,
      ),
    );
  });

  it("without a source leads to Add source and says how to come back; a role that may not add one is told who can", async () => {
    search = "";
    const empty = await render({ options: { connections: [], projects: [] } });
    expect(empty).toContain(en.sources.emptyTitle);
    expect(empty).toContain(en.sources.emptyText);
    expect(empty).toContain(`href="/workspaces/${W}/connections/new"`);
    expect(empty).not.toContain(en.footer.continue);
    const noRole = await render({
      options: { connections: [], projects: [] },
      canAddSource: false,
    });
    expect(noRole).toContain(en.sources.emptyNoRole);
    expect(noRole).not.toContain("/connections/new");
  });

  it("opens Sources for a step ahead of what is filled in", async () => {
    for (const step of ["review", "done", "nope"]) {
      search = `step=${step}`;
      const html = await render();
      expect(html).toContain('data-step="sources"');
      expect(html).not.toContain(en.footer.create);
    }
  });

  it("opens Done for the session's install, at any step, once the server still lists it", async () => {
    const REQUEST = "00000000-0000-4000-8000-0000000000c1";
    const DASHBOARD = "00000000-0000-4000-8000-0000000000d1";
    window.sessionStorage.setItem(
      storedInstallKey(W),
      JSON.stringify({
        requestId: REQUEST,
        dashboardId: DASHBOARD,
        name: "Ops",
      }),
    );
    readStoreTemplateInstalls.mockResolvedValue({
      installs: [{ requestId: REQUEST, dashboardIds: [DASHBOARD] }],
    });
    for (const step of ["review", "sources"]) {
      search = `step=${step}`;
      const html = await render();
      expect(html).toContain('data-step="done"');
      expect(html).toContain("Ops is ready");
      expect(html).toContain(
        `href="/workspaces/${W}/dashboards/developer/products/${REQUEST}"`,
      );
      expect(html).not.toContain(en.footer.create);
    }
  });
});
