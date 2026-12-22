import { describe, expect, it, vi } from "vitest";

import { workspaceAreas, type NavPermissions } from "@/lib/app-nav";
import { newDashboardHref, pairHref, templatesHref } from "@/lib/build-links";

import { builtInCommands, type BuiltInContext } from "./built-in";

const W = "11111111-2222-3333-4444-555555555555";
const OWNER: NavPermissions = {
  viewDevices: true,
  createConnections: true,
  editData: true,
  createDashboards: true,
  manageDevices: true,
  addMembers: true,
};
const VIEWER: NavPermissions = { viewDevices: false, createConnections: false };

function context(
  permissions: NavPermissions,
  more: Omit<Partial<BuiltInContext>, "actions"> = {},
) {
  const actions = {
    navigate: vi.fn<(href: string) => void>(),
    newWorkspace: vi.fn(),
    setTheme: vi.fn(),
    setLanguage: vi.fn(),
    toggleMenu: vi.fn(),
    signOut: vi.fn(),
  };
  const ctx: BuiltInContext = {
    workspaceId: W,
    areas: workspaceAreas(W, permissions),
    permissions,
    theme: "system",
    language: null,
    menu: "full",
    labels: {
      area: (key) => `area ${key}`,
      group: (key) => `group ${key}`,
      item: (key) => `item ${key}`,
      action: (key) => `action ${key}`,
      language: (name) => `language ${name}`,
    },
    actions,
    ...more,
  };
  return { ...ctx, actions };
}

const ids = (ctx: BuiltInContext) => builtInCommands(ctx).map((c) => c.id);
const byId = (ctx: BuiltInContext, id: string) =>
  builtInCommands(ctx).find((c) => c.id === id);

describe("builtInCommands: pages", () => {
  for (const [name, permissions] of [
    ["an owner", OWNER],
    ["a viewer", VIEWER],
  ] as const) {
    it(`lists every item of every visible area for ${name}`, () => {
      const ctx = context(permissions);
      const pages = builtInCommands(ctx).filter((c) => c.group === "pages");
      const items = ctx.areas.flatMap((area) =>
        area.groups.flatMap((group) =>
          group.items.map((item) => ({ area, item })),
        ),
      );
      expect(pages.map((page) => page.id)).toEqual(
        items.map(({ item }) => `page:${item.key}`),
      );
      for (const [n, { area, item }] of items.entries()) {
        const page = pages[n]!;
        expect(page.label).toBe(`item ${item.key}`);
        expect(page.hint).toBe(`area ${area.key}`);
        expect(page.icon).toBe(item.icon);
        page.run();
        expect(ctx.actions.navigate).toHaveBeenLastCalledWith(item.href);
      }
    });
  }

  it("opens the Templates index for Templates, for a viewer too", () => {
    for (const permissions of [OWNER, VIEWER]) {
      const ctx = context(permissions);
      byId(ctx, "page:templates")!.run();
      expect(ctx.actions.navigate).toHaveBeenLastCalledWith(templatesHref(W));
    }
  });

  it("has no Screens page without viewDevices", () => {
    expect(ids(context(OWNER))).toContain("page:screens");
    expect(ids(context({ ...OWNER, viewDevices: false }))).not.toContain(
      "page:screens",
    );
  });
});

describe("builtInCommands: actions", () => {
  it("offers an owner every action, in the spec's order", () => {
    const actions = builtInCommands(context(OWNER)).filter(
      (c) => c.group === "actions",
    );
    expect(actions.map((c) => c.id)).toEqual([
      "action:add-source",
      "action:create-dashboard",
      "action:pair-screen",
      "action:invite",
      "action:create-workspace",
      "action:theme-light",
      "action:theme-dark",
      "action:language-en",
      "action:language-de",
      "action:menu",
      "action:sign-out",
    ]);
  });

  it("has no add source without createConnections", () => {
    expect(ids(context({ ...OWNER, createConnections: false }))).not.toContain(
      "action:add-source",
    );
  });

  it("has no pair a screen without viewDevices (or devices:manage)", () => {
    expect(ids(context({ ...OWNER, viewDevices: false }))).not.toContain(
      "action:pair-screen",
    );
    expect(ids(context({ ...OWNER, manageDevices: false }))).not.toContain(
      "action:pair-screen",
    );
  });

  it("lists only what a viewer may do", () => {
    expect(
      builtInCommands(context(VIEWER))
        .filter((c) => c.group === "actions")
        .map((c) => c.id),
    ).toEqual([
      "action:create-workspace",
      "action:theme-light",
      "action:theme-dark",
      "action:language-en",
      "action:language-de",
      "action:menu",
      "action:sign-out",
    ]);
  });

  it('"Create workspace" is offered and opens the flyout', () => {
    for (const permissions of [OWNER, VIEWER]) {
      const ctx = context(permissions);
      const create = byId(ctx, "action:create-workspace")!;
      expect(create.label).toBe("action createWorkspace");
      expect(create.icon).toBe("plus");
      create.run();
      expect(ctx.actions.newWorkspace).toHaveBeenCalledTimes(1);
      // The shell's own state, not a page: nothing navigates.
      expect(ctx.actions.navigate).not.toHaveBeenCalled();
    }
  });

  it("opens where each action happens", () => {
    const ctx = context(OWNER);
    const run = (id: string) => {
      byId(ctx, id)!.run();
      return ctx.actions.navigate.mock.lastCall?.[0];
    };
    expect(run("action:add-source")).toBe(`/workspaces/${W}/connections/new`);
    // The Dashboards list with the create flyout open (plan Task 14).
    expect(run("action:create-dashboard")).toBe(newDashboardHref(W));
    expect(run("action:create-dashboard")).toBe(
      `/workspaces/${W}/dashboards?new=blank`,
    );
    // The Screens page with the pairing flyout open (plan Task 12).
    expect(run("action:pair-screen")).toBe(pairHref(W));
    expect(run("action:pair-screen")).toBe(`/workspaces/${W}/screens?pair=1`);
    expect(run("action:invite")).toBe(`/workspaces/${W}/team#invite-email`);
  });

  it("offers the other themes and languages, and runs them", () => {
    const ctx = context(OWNER, { theme: "dark", language: "de" });
    expect(
      ids(ctx).filter((id) => /^action:(theme|language)/.test(id)),
    ).toEqual([
      "action:theme-system",
      "action:theme-light",
      "action:language-auto",
      "action:language-en",
    ]);
    byId(ctx, "action:theme-light")!.run();
    expect(ctx.actions.setTheme).toHaveBeenCalledWith("light");
    byId(ctx, "action:language-en")!.run();
    expect(ctx.actions.setLanguage).toHaveBeenCalledWith("en");
    byId(ctx, "action:language-auto")!.run();
    expect(ctx.actions.setLanguage).toHaveBeenLastCalledWith(null);
    expect(byId(ctx, "action:language-en")!.label).toBe("language English");
    expect(byId(ctx, "action:language-auto")!.label).toBe(
      "action languageAuto",
    );
  });

  it("minimizes or expands the menu, and not at all when it is forced", () => {
    const full = context(OWNER, { menu: "full", menuShortcut: "⌘B" });
    const minimize = byId(full, "action:menu")!;
    expect(minimize.label).toBe("action minimizeMenu");
    expect(minimize.hint).toBe("⌘B");
    minimize.run();
    expect(full.actions.toggleMenu).toHaveBeenCalledTimes(1);
    expect(
      byId(context(OWNER, { menu: "minimized" }), "action:menu")!.label,
    ).toBe("action expandMenu");
    expect(ids(context(OWNER, { menu: null }))).not.toContain("action:menu");
  });

  it("signs out", () => {
    const ctx = context(VIEWER);
    byId(ctx, "action:sign-out")!.run();
    expect(ctx.actions.signOut).toHaveBeenCalledTimes(1);
  });

  it("has unique ids", () => {
    const all = ids(context(OWNER));
    expect(new Set(all).size).toBe(all.length);
  });
});
