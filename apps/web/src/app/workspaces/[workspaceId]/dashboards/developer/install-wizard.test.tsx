import { describe, expect, it, vi } from "vitest";
import type { DeveloperTemplateOptions } from "@netrics/contracts";

import { renderI18n } from "@/lib/i18n/test-render";
import { dashboardsDe } from "@/messages/dashboards/de";
import { dashboardsEn } from "@/messages/dashboards/en";

import { DeveloperInstallWizard } from "./install-wizard";

let search = "";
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
const render = (
  props: Partial<Parameters<typeof DeveloperInstallWizard>[0]> = {},
  locale: "en" | "de" = "en",
) =>
  renderI18n(
    <DeveloperInstallWizard
      workspaceId={W}
      options={options}
      projectId={null}
      canAddSource
      canFixSources
      {...props}
    />,
    locale,
  );
const checked = (html: string) =>
  [...html.matchAll(/<[^>]*role="checkbox"[^>]*>/g)].map((match) =>
    match[0].includes('aria-checked="true"'),
  );
const en = dashboardsEn.developerInstall;

describe("Developer Portfolio install wizard: Sources (moved from the form, #876)", () => {
  it("starts on Sources with every set-up source chosen and names each source's project", () => {
    search = "";
    const html = render();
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

  it("a role that may not finish a source's setup gets no dead link", () => {
    search = "";
    const html = render({ canFixSources: false });
    expect(html).not.toContain(`/connections/${PENDING}`);
  });

  it("speaks German", () => {
    search = "";
    const html = render({}, "de");
    expect(html).toContain("Railway · 1 Ressource · Projekt: Shop");
    expect(html).toContain('value="Developer-Portfolio"');
    expect(html).toContain(dashboardsDe.developerInstall.footer.continue);
  });

  it("names the limit of 80 sources as the group's error and blocks Continue", () => {
    search = "";
    expect(render({ options: many(80) })).not.toContain(
      "Choose at most 80 sources",
    );
    const over = render({ options: many(81) }, "de");
    expect(over).toContain("Wähle höchstens 80 Quellen");
    expect(over).toMatch(
      new RegExp(
        `<button[^>]*aria-disabled="true"[^>]*>(?:(?!</button>).)*${dashboardsDe.developerInstall.footer.continue}`,
      ),
    );
  });

  it("without a source leads to Add source and says how to come back; a role that may not add one is told who can", () => {
    search = "";
    const empty = render({ options: { connections: [], projects: [] } });
    expect(empty).toContain(en.sources.emptyTitle);
    expect(empty).toContain(en.sources.emptyText);
    expect(empty).toContain(`href="/workspaces/${W}/connections/new"`);
    expect(empty).not.toContain(en.footer.continue);
    const noRole = render({
      options: { connections: [], projects: [] },
      canAddSource: false,
    });
    expect(noRole).toContain(en.sources.emptyNoRole);
    expect(noRole).not.toContain("/connections/new");
  });

  it("opens Sources for a step ahead of what is filled in", () => {
    for (const step of ["review", "done", "nope"]) {
      search = `step=${step}`;
      const html = render();
      expect(html).toContain('data-step="sources"');
      expect(html).not.toContain(en.footer.create);
    }
  });
});
