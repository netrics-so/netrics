import { beforeEach, describe, expect, it, vi } from "vitest";

import { renderI18n } from "@/lib/i18n/test-render";

import { AppShell, type AppShellProps } from "./app-shell";

const W = "11111111-2222-3333-4444-555555555555";
let pathname = `/workspaces/${W}`;

vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
}));

function props(overrides: Partial<AppShellProps> = {}): AppShellProps {
  return {
    workspaceId: W,
    workspaces: [{ id: W, name: "Acme Studio" }],
    projects: [],
    activeProjectId: null,
    userName: "Ada Lovelace",
    permissions: { viewDevices: true, createConnections: true, editData: true },
    attention: 0,
    initialMenu: "full",
    children: <p>Page</p>,
    ...overrides,
  };
}

const render = (overrides: Partial<AppShellProps> = {}, locale?: "en" | "de") =>
  renderI18n(<AppShell {...props(overrides)} />, locale);

/** The opening tag of the element with `testId`. */
function tag(html: string, testId: string): string {
  const match = new RegExp(`<[^>]*data-testid="${testId}"[^>]*>`).exec(html);
  if (!match) throw new Error(`no ${testId}`);
  return match[0];
}

beforeEach(() => {
  pathname = `/workspaces/${W}`;
});

describe("AppShell", () => {
  it("frames the page: banner, named navigation, the content as main", () => {
    const html = render();
    expect(html).toContain("<header");
    expect(html).toMatch(
      /<nav aria-label="Areas"[^>]*data-testid="area-switcher"/,
    );
    expect(html).toMatch(/<nav data-testid="side-nav" aria-label="Build menu"/);
    expect(tag(html, "content")).toMatch(/^<main id="main"/);
    expect(html).toContain("<p>Page</p>");
  });

  it("marks the area and the item of the path", () => {
    pathname = `/workspaces/${W}/sources`;
    const html = render();
    expect(tag(html, "area-data")).toContain('aria-current="true"');
    expect(tag(html, "area-build")).not.toContain("aria-current");
    expect(tag(html, "nav-sources")).toContain('aria-current="page"');
    expect(html).toContain('aria-label="Data menu"');
    // Data's items, not Build's.
    expect(html).toContain('data-testid="nav-customApis"');
    expect(html).not.toContain('data-testid="nav-overview"');
  });

  it("marks the item of a page below it, not as its page", () => {
    pathname = `/workspaces/${W}/connections/c1`;
    expect(tag(render(), "nav-sources")).toContain('aria-current="true"');
  });

  it("renders the stored menu state on the server", () => {
    expect(tag(render(), "shell")).toContain('data-menu="full"');
    const minimized = render({ initialMenu: "minimized" });
    expect(tag(minimized, "shell")).toContain('data-menu="minimized"');
    expect(tag(minimized, "logo-toggle")).toContain('aria-expanded="false"');
    expect(tag(minimized, "menu-edge-toggle")).toContain(
      'aria-label="Expand menu"',
    );
  });

  it("forces the menu minimized in the Studio, without toggles", () => {
    pathname = `/workspaces/${W}/dashboards/d1/studio`;
    const html = render();
    expect(tag(html, "shell")).toContain('data-menu="minimized"');
    expect(html).not.toContain('data-testid="logo-toggle"');
    expect(html).not.toContain('data-testid="menu-edge-toggle"');
    expect(tag(html, "nav-dashboards")).toContain('aria-current="true"');
  });

  it("has no shell in TV mode", () => {
    pathname = `/workspaces/${W}/dashboards/d1/tv`;
    expect(render()).toBe("<p>Page</p>");
  });

  it("hides what the role may not open", () => {
    pathname = `/workspaces/${W}/sources`;
    const html = render({
      permissions: { viewDevices: false, createConnections: false },
    });
    expect(html).not.toContain('data-testid="nav-addSource"');
    expect(html).not.toContain('data-testid="nav-data"');
    pathname = `/workspaces/${W}`;
    expect(
      render({ permissions: { viewDevices: false, createConnections: false } }),
    ).not.toContain('data-testid="nav-screens"');
  });

  it("counts the sources needing attention on Sync health", () => {
    pathname = `/workspaces/${W}/data`;
    const html = render({ attention: 2 });
    expect(html).toContain("2 sources need attention");
    expect(render({ attention: 0 })).not.toContain("need attention");
  });

  it("shows the workspace, who is signed in and the project switcher", () => {
    const html = render({
      projects: [{ id: "p1", name: "Marketing" }],
      activeProjectId: "p1",
    });
    expect(html).toContain("Acme Studio");
    expect(html).toContain('aria-label="Signed in as Ada Lovelace"');
    expect(html).toMatch(/<option value="p1" selected="">Marketing<\/option>/);
    // Minimized, the switcher stays in place (so nothing below it moves)
    // but faded and inert; full, it is live.
    const frame = (html: string) =>
      /<div data-slot="project-switcher-frame"[^>]*>/.exec(html)![0];
    expect(frame(html)).not.toContain("inert");
    const minimized = render({
      initialMenu: "minimized",
      projects: [{ id: "p1", name: "Marketing" }],
    });
    expect(frame(minimized)).toContain('inert=""');
    expect(frame(minimized)).toContain("opacity-0");
  });

  it("names the logo toggle by what it shows and what it does", () => {
    expect(tag(render(), "logo-toggle")).toContain(
      'aria-label="netrics, Minimize menu"',
    );
    expect(tag(render({}, "de"), "logo-toggle")).toContain(
      'aria-label="netrics, Menü minimieren"',
    );
  });

  it("puts the active area's pill under it", () => {
    pathname = `/workspaces/${W}/team`;
    expect(tag(render(), "area-switcher")).toContain(
      "--area-count:3;--area-index:2",
    );
  });
});
