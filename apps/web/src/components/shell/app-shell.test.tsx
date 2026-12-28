import { beforeEach, describe, expect, it, vi } from "vitest";

import { renderI18n } from "@/lib/i18n/test-render";

import { AppShell, type AppShellProps } from "./app-shell";

const W = "11111111-2222-3333-4444-555555555555";
let pathname = `/workspaces/${W}`;

vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
}));

function props(overrides: Partial<AppShellProps> = {}): AppShellProps {
  return {
    workspaceId: W,
    workspaces: [{ id: W, name: "Acme Studio" }],
    projects: [],
    activeProjectId: null,
    userName: "Ada Lovelace",
    language: null,
    permissions: { viewDevices: true, createConnections: true, editData: true },
    failing: [],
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

/**
 * The element with `testId`: its name and attributes, read in whatever
 * order React writes them.
 */
function element(
  html: string,
  testId: string,
): { name: string; attributes: Record<string, string> } {
  const opening = tag(html, testId);
  const attributes: Record<string, string> = {};
  for (const [, name, value] of opening.matchAll(/([\w:-]+)="([^"]*)"/g))
    attributes[name!] = value!;
  return { name: /^<(\w+)/.exec(opening)![1]!, attributes };
}

beforeEach(() => {
  pathname = `/workspaces/${W}`;
});

describe("AppShell", () => {
  it("frames the page: banner, named navigation, the content as main", () => {
    const html = render();
    expect(html).toContain("<header");
    const areas = element(html, "area-switcher");
    expect(areas.name).toBe("nav");
    expect(areas.attributes["aria-label"]).toBe("Areas");
    const menu = element(html, "side-nav");
    expect(menu.name).toBe("nav");
    expect(menu.attributes["aria-label"]).toBe("Build menu");
    const content = element(html, "content");
    expect(content.name).toBe("main");
    expect(content.attributes.id).toBe("main");
    expect(html).toContain("<p>Page</p>");
  });

  it("opens with a skip link to the content, in both languages", () => {
    const html = render();
    const shell = html.slice(html.indexOf('data-testid="shell"'));
    // The first link or button inside the shell.
    const first = /<(a|button)\b[^>]*>/.exec(shell)![0];
    expect(first).toContain('data-testid="skip-link"');
    expect(first).toContain('href="#main"');
    expect(html).toMatch(/data-testid="skip-link"[^>]*>Skip to content</);
    expect(render({}, "de")).toMatch(
      /data-testid="skip-link"[^>]*>Zum Inhalt springen</,
    );
    // Not focusable on its own: a click in the page does not focus it.
    expect(tag(html, "content")).not.toContain("tabindex");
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

  it("counts the sources needing attention on Sync health and the bell", () => {
    pathname = `/workspaces/${W}/data`;
    const failing = [
      { id: "c1", name: "Railway", health: "auth_failed" },
      { id: "c2", name: "Stripe", health: "setup" },
    ] as const;
    const html = render({ failing });
    expect(html).toContain("2 sources need attention");
    expect(tag(html, "bell")).toContain(
      'aria-label="Source health: 2 sources need attention"',
    );
    expect(html).toContain('data-testid="bell-dot"');
    const none = render({ failing: [] });
    expect(none).not.toContain("need attention");
    expect(tag(none, "bell")).toContain('aria-label="Source health"');
    expect(none).not.toContain('data-testid="bell-dot"');
  });

  it("fills the slots: the workspace switcher, the bell, the account menu", () => {
    const html = render({
      projects: [{ id: "p1", name: "Marketing" }],
      activeProjectId: "p1",
    });
    expect(html).toContain(
      '<span class="sr-only">Acme Studio, Marketing: switch workspace or project</span>',
    );
    expect(tag(html, "workspace-switcher")).toContain('aria-expanded="false"');
    expect(html).toMatch(/data-testid="workspace-switcher-initial"[^>]*>A</);
    expect(html).toContain(
      '<span class="sr-only">Account menu for Ada Lovelace</span>',
    );
    expect(tag(html, "bell")).toContain('aria-expanded="false"');
    // The popovers render only when open.
    expect(html).not.toContain("workspace-switcher-popover");
    // No projects: the second line says what it is; German labels.
    expect(render({}, "de")).toContain(
      ">Acme Studio, Workspace: Workspace oder Projekt wechseln</span>",
    );
  });

  it("puts the search pill in the top bar, at rest, with the announcer", () => {
    const html = render();
    const header = html.slice(
      html.indexOf("<header"),
      html.indexOf("</header>"),
    );
    expect(tag(header, "search-pill")).toContain('data-state="rest"');
    expect(tag(header, "search-open")).toContain(
      'aria-label="Search or jump to…"',
    );
    expect(html).toContain('data-testid="bottom-notice"');
    expect(tag(html, "notice-announcer-polite")).toContain('role="status"');
    expect(tag(html, "notice-announcer-assertive")).toContain('role="alert"');
    expect(tag(render({}, "de"), "search-open")).toContain(
      'aria-label="Suchen oder springen zu…"',
    );
  });

  it("minimized, the switcher keeps its row and fades the name", () => {
    const minimized = render({ initialMenu: "minimized" });
    expect(tag(minimized, "workspace-switcher-name")).toContain("opacity-0");
    expect(tag(render(), "workspace-switcher-name")).not.toContain("opacity-0");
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
