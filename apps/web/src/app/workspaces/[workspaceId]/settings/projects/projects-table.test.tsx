// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Project } from "@netrics/contracts";
import type { Locale, WorkspaceRole } from "@netrics/domain";

import { ShellProjectSwitch } from "@/components/shell/use-project-switch";
import { ApiError } from "@/lib/api";
import { mountI18n } from "@/lib/i18n/test-render";
import { settle } from "@/test/interact";
import { commonEn } from "@/messages/common/en";
import { settingsDe } from "@/messages/settings/de";
import { settingsEn } from "@/messages/settings/en";

import { ProjectsList, type ProjectPermissions } from "./projects-table";

const archiveProject = vi.fn();
const unarchiveProject = vi.fn();
const setActiveProject = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  archiveProject: (...args: unknown[]) => archiveProject(...args) as unknown,
  unarchiveProject: (...args: unknown[]) =>
    unarchiveProject(...args) as unknown,
  setActiveProject: (...args: unknown[]) =>
    setActiveProject(...args) as unknown,
}));
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh }),
}));
const notify = vi.fn();
vi.mock("@/lib/notify/notify-provider", async (original) => ({
  ...(await original<typeof import("@/lib/notify/notify-provider")>()),
  useNotify: () => notify,
}));

const t = settingsEn.projectsPage;
const WORKSPACE = "00000000-0000-4000-8000-000000000001";
const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function project(n: number, name: string, archived = false): Project {
  return {
    id: ID(n),
    workspaceId: WORKSPACE,
    name,
    archivedAt: archived ? "2026-12-10T10:00:00.000Z" : null,
    createdAt: "2026-12-01T10:00:00.000Z",
  } as Project;
}

const apps = project(1, "Mobile apps");
const web = project(2, "Website");
const old = project(3, "Old brand", true);
const legacy = project(4, "Legacy", true);

const OWNER: ProjectPermissions = { create: true, rename: true };
const VIEWER: ProjectPermissions = { create: false, rename: false };

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  vi.clearAllMocks();
});

let setProjects: (projects: Project[]) => void = () => {};
function Harness(props: Parameters<typeof ProjectsList>[0]) {
  const [projects, set] = useState(props.projects);
  setProjects = set;
  return <ProjectsList {...props} projects={projects} />;
}

async function mount(
  options: {
    projects?: Project[];
    can?: ProjectPermissions;
    role?: WorkspaceRole;
    active?: string | null;
    dashboards?: { projectId: string | null }[] | null;
    connections?: { projectId: string | null }[] | null;
    search?: string;
    locale?: Locale;
  } = {},
) {
  window.history.replaceState(
    null,
    "",
    `/workspaces/${WORKSPACE}/settings/projects${options.search ?? ""}`,
  );
  ({ unmount } = await mountI18n(
    <Harness
      workspaceId={WORKSPACE}
      projects={options.projects ?? [apps, web, old]}
      dashboards={
        options.dashboards === undefined
          ? [
              { projectId: apps.id },
              { projectId: apps.id },
              { projectId: null },
            ]
          : options.dashboards
      }
      connections={
        options.connections === undefined
          ? [{ projectId: apps.id }]
          : options.connections
      }
      activeProjectId={options.active ?? null}
      role={options.role ?? (options.can === VIEWER ? "viewer" : "owner")}
      can={options.can ?? OWNER}
    />,
    options.locale ?? "en",
  ));
}

const table = () =>
  document.querySelector<HTMLElement>('[data-testid="projects-table"]')!;
const rows = () => [
  ...table().querySelectorAll<HTMLElement>('tbody [role="row"]'),
];
const rowOf = (name: string) =>
  rows().find((row) => row.textContent?.includes(name))!;
const tiles = () =>
  [...document.querySelectorAll<HTMLElement>("button[aria-pressed]")].map(
    (tile) => tile.textContent ?? "",
  );
const menuButton = (name: string) =>
  table().querySelector<HTMLElement>(
    `[aria-label="${t.menuLabel.replace("{name}", name)}"]`,
  );
const unarchive = (name: string) =>
  [...rowOf(name).querySelectorAll<HTMLButtonElement>("button")].find(
    (button) => button.textContent === t.unarchive,
  )!;

async function openMenu(name: string) {
  const button = menuButton(name)!;
  await act(async () => {
    button.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    button.click();
  });
  await settle();
  return [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')];
}

async function press(element: HTMLElement) {
  await act(async () => {
    element.click();
  });
  await settle();
}

const dialog = () =>
  document.querySelector<HTMLElement>('[role="alertdialog"], [role="dialog"]');
const dialogButton = (text: string) =>
  [...(dialog()?.querySelectorAll<HTMLElement>("button") ?? [])].find(
    (button) => button.textContent === text,
  );

describe("ProjectsList", () => {
  it("says how many are active and archived, and the hint under the table", async () => {
    await mount();
    expect(document.body.textContent).toContain("2 active, 1 archived");
    expect(document.body.textContent).toContain(t.hint);
    expect(rows().map((row) => row.querySelector("a")?.textContent)).toEqual([
      "Mobile apps",
      "Website",
    ]);
  });

  it("the header line is the Admin pages' one: the counts, then the reader's role", async () => {
    await mount({ can: VIEWER });
    expect(document.body.textContent).toContain(
      "2 active, 1 archived. Your role: Viewer.",
    );
    await unmount?.();
    unmount = null;
    await mount({ locale: "de" });
    expect(document.body.textContent).toContain(
      "2 aktiv, 1 archiviert. Deine Rolle: Inhaber.",
    );
  });

  it("the Archived tile only with an archived project", async () => {
    await mount();
    expect(tiles()).toEqual([
      expect.stringContaining(t.tiles.active),
      expect.stringContaining(t.tiles.archived),
    ]);
    await unmount?.();
    await mount({ projects: [apps, web], search: "?show=archived" });
    expect(tiles()).toEqual([expect.stringContaining(t.tiles.active)]);
    // ?show=archived without an archived project is the Active tile.
    expect(rows()).toHaveLength(2);
    expect(document.body.textContent).toContain("2 active");
    expect(document.body.textContent).not.toContain("archived,");
  });

  it('"Shown now" on the active one', async () => {
    await mount({ active: web.id });
    expect(rowOf("Website").textContent).toContain(t.shownNow);
    expect(rowOf("Mobile apps").textContent).not.toContain(t.shownNow);
  });

  it("counts each project's dashboards and sources", async () => {
    await mount();
    expect(rowOf("Mobile apps").textContent).toContain(
      "2 dashboards, 1 source",
    );
    expect(rowOf("Website").textContent).toContain("0 dashboards, 0 sources");
  });

  it('"–" when the dashboards could not be read', async () => {
    await mount({ dashboards: null });
    for (const name of ["Mobile apps", "Website"]) {
      const seen = [
        ...rowOf(name).querySelectorAll('[aria-hidden="true"]'),
      ].filter((element) => element.textContent === t.contentsUnknown);
      expect(seen.length).toBeGreaterThan(0);
      expect(rowOf(name).textContent).toContain(t.contentsUnknownLabel);
      expect(rowOf(name).textContent).not.toContain("dashboards");
    }
    // Nothing else fails: the names, menus and tiles are there.
    expect(menuButton("Mobile apps")).not.toBeNull();
    expect(tiles()).toHaveLength(2);
  });

  it("a viewer has no menu and a plain row", async () => {
    await mount({ can: VIEWER });
    expect(rows()).toHaveLength(2);
    expect(table().querySelector("a")).toBeNull();
    expect(menuButton("Mobile apps")).toBeNull();
    const create = [...document.querySelectorAll("button")].find(
      (button) => button.textContent === t.newProject,
    )!;
    expect(
      create.getAttribute("aria-disabled") === "true" ||
        (create as HTMLButtonElement).disabled,
    ).toBe(true);
    // Under Archived: no Unarchive for a viewer either.
    await unmount?.();
    await mount({ can: VIEWER, search: "?show=archived" });
    expect(rows()).toHaveLength(1);
    expect(rowOf("Old brand").querySelector("button")).toBeNull();
  });

  it("the row menu: Rename, Show only this project, Archive; not Show only on the one shown", async () => {
    await mount({ active: web.id });
    expect((await openMenu("Mobile apps")).map((i) => i.textContent)).toEqual([
      t.rename,
      t.showOnly,
      t.archive,
    ]);
    await act(async () => {
      document.activeElement?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    await settle();
    expect((await openMenu("Website")).map((i) => i.textContent)).toEqual([
      t.rename,
      t.archive,
    ]);
  });

  it("an archived row has no menu of one item: its Unarchive is in the row", async () => {
    await mount({ search: "?show=archived" });
    expect(rowOf("Old brand")).toBeDefined();
    expect(menuButton("Old brand")).toBeNull();
    expect(unarchive("Old brand")).toBeDefined();
  });

  it("no project: the empty state with New project, and without it for a viewer", async () => {
    await mount({ projects: [] });
    expect(document.body.textContent).toContain(t.emptyDescription);
    expect(table()).toBeNull();
    await unmount?.();
    await mount({ projects: [], can: VIEWER });
    expect(document.body.textContent).toContain(t.emptyDescription);
  });

  it("Archive asks, names what it hides, and is not destructive; Cancel sends nothing", async () => {
    await mount();
    const items = await openMenu("Mobile apps");
    await press(items.find((i) => i.textContent === t.archive)!);
    expect(dialog()?.textContent).toContain("Archive Mobile apps?");
    expect(dialog()?.textContent).toContain(
      "Its 2 dashboards and 1 source leave the lists and pickers. Screens keep showing its dashboards.",
    );
    expect(dialogButton(t.questions.archiveConfirm)).toBeDefined();
    await press(dialogButton(commonEn.common.cancel)!);
    expect(archiveProject).not.toHaveBeenCalled();
  });

  it("archiving says so with Undo, which unarchives", async () => {
    archiveProject.mockResolvedValue({ project: apps });
    unarchiveProject.mockResolvedValue({ project: apps });
    await mount();
    await press(
      (await openMenu("Mobile apps")).find((i) => i.textContent === t.archive)!,
    );
    await press(dialogButton(t.questions.archiveConfirm)!);
    expect(archiveProject).toHaveBeenCalledWith(WORKSPACE, apps.id);
    expect(refresh).toHaveBeenCalledTimes(1);
    const notice = notify.mock.calls[0]![0] as {
      title: string;
      action: { label: string; onAction: () => void };
    };
    expect(notice.title).toBe("Archived Mobile apps.");
    expect(notice.action.label).toBe(t.undo);
    await act(async () => notice.action.onAction());
    await settle();
    expect(unarchiveProject).toHaveBeenCalledWith(WORKSPACE, apps.id);
  });

  it("archiving a project gone meanwhile (404) is told and reads the list again", async () => {
    archiveProject.mockRejectedValue(new ApiError(404, "project_not_found"));
    await mount();
    await press(
      (await openMenu("Website")).find((i) => i.textContent === t.archive)!,
    );
    await press(dialogButton(t.questions.archiveConfirm)!);
    expect(notify).toHaveBeenCalledWith({
      kind: "error",
      title: "Website is no longer in this workspace.",
    });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("Unarchive runs at once; a second press while it runs sends nothing, and the button keeps the focus", async () => {
    let resolve: (value: unknown) => void = () => {};
    unarchiveProject.mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    await mount({ projects: [apps, old, legacy], search: "?show=archived" });
    expect(document.body.textContent).toContain("1 active, 2 archived");
    const button = unarchive("Old brand");
    button.focus();
    await press(button);
    await press(button);
    expect(unarchiveProject).toHaveBeenCalledTimes(1);
    expect(button.disabled).toBe(false);
    expect(document.activeElement).toBe(button);
    expect(dialog()).toBeNull();
    await act(async () => resolve({ project: old }));
    await settle();
    expect(notify).toHaveBeenCalledWith({
      kind: "success",
      title: "Unarchived Old brand.",
    });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("Unarchive refused (403) is told and reads the list again", async () => {
    unarchiveProject.mockRejectedValue(new ApiError(403, "forbidden"));
    await mount({ search: "?show=archived" });
    await press(unarchive("Old brand"));
    expect(notify).toHaveBeenCalledWith({
      kind: "error",
      title: t.failed.forbidden,
    });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("Unarchive failing otherwise (429) is the API's message; nothing is read again", async () => {
    unarchiveProject.mockRejectedValue(new ApiError(429, "rate_limited"));
    await mount({ search: "?show=archived" });
    await press(unarchive("Old brand"));
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify.mock.calls[0]![0]).toMatchObject({ kind: "error" });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("Show only this project switches and says so", async () => {
    setActiveProject.mockResolvedValue({ activeProjectId: apps.id });
    await mount();
    await press(
      (await openMenu("Mobile apps")).find(
        (i) => i.textContent === t.showOnly,
      )!,
    );
    expect(setActiveProject).toHaveBeenCalledWith(WORKSPACE, apps.id);
    expect(notify).toHaveBeenCalledWith({
      kind: "success",
      title: "Showing only Mobile apps.",
    });
    expect(rowOf("Mobile apps").textContent).toContain(t.shownNow);
  });

  it("inside the shell, Show only uses the shell's one switch (its lock and pending row)", async () => {
    const choose = vi.fn(async () => "switched" as const);
    const shell = {
      activeId: null,
      pending: null,
      failed: null,
      choose,
      dismiss: () => {},
    };
    window.history.replaceState(
      null,
      "",
      `/workspaces/${WORKSPACE}/settings/projects`,
    );
    ({ unmount } = await mountI18n(
      <ShellProjectSwitch value={shell}>
        <Harness
          workspaceId={WORKSPACE}
          projects={[apps, web, old]}
          dashboards={[]}
          connections={[]}
          activeProjectId={null}
          role="owner"
          can={OWNER}
        />
      </ShellProjectSwitch>,
    ));
    await press(
      (await openMenu("Mobile apps")).find(
        (i) => i.textContent === t.showOnly,
      )!,
    );
    expect(choose).toHaveBeenCalledWith(apps.id);
    expect(setActiveProject).not.toHaveBeenCalled();
  });

  it("the Unarchive button is named by its label and the project, in German too", async () => {
    await mount({ search: "?show=archived", locale: "de" });
    const de = settingsDe.projectsPage;
    const button = [
      ...rowOf("Old brand").querySelectorAll<HTMLButtonElement>("button"),
    ].find((b) => b.textContent === de.unarchive)!;
    const name = (button.getAttribute("aria-labelledby") ?? "")
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join(" ");
    expect(name).toBe("Aus dem Archiv holen Old brand");
  });
  it("after Unarchive the focus goes to the next archived row's Unarchive, and to the Active tile after the last", async () => {
    unarchiveProject.mockResolvedValue({});
    await mount({ projects: [apps, old, legacy], search: "?show=archived" });
    const first = unarchive("Old brand");
    first.focus();
    await press(first);
    // The list read again: Old brand is active now.
    await act(async () =>
      setProjects([apps, { ...old, archivedAt: null }, legacy]),
    );
    await settle();
    expect(document.activeElement).toBe(unarchive("Legacy"));

    await press(unarchive("Legacy"));
    await act(async () =>
      setProjects([
        apps,
        { ...old, archivedAt: null },
        { ...legacy, archivedAt: null },
      ]),
    );
    await settle();
    const active = document.activeElement as HTMLElement;
    expect(active.getAttribute("aria-pressed")).toBe("true");
    expect(active.textContent).toContain(t.tiles.active);
    expect(tiles()).toHaveLength(1);
  });

  it("after Archive the focus goes to the next active row's link", async () => {
    archiveProject.mockResolvedValue({});
    await mount();
    await press(
      (await openMenu("Mobile apps")).find((i) => i.textContent === t.archive)!,
    );
    await press(dialogButton(t.questions.archiveConfirm)!);
    await act(async () =>
      setProjects([
        { ...apps, archivedAt: "2026-12-20T10:00:00.000Z" },
        web,
        old,
      ]),
    );
    await settle(60);
    const link = document.activeElement as HTMLElement;
    expect(link.tagName).toBe("A");
    expect(link.textContent).toBe("Website");
  });
  it("archiving the project shown now says the member goes back to All projects", async () => {
    await mount({ active: apps.id });
    await press(
      (await openMenu("Mobile apps")).find((i) => i.textContent === t.archive)!,
    );
    expect(dialog()?.textContent).toContain(t.questions.archiveShownNow);
    await press(dialogButton(commonEn.common.cancel)!);
    await press(
      (await openMenu("Website")).find((i) => i.textContent === t.archive)!,
    );
    expect(dialog()?.textContent).not.toContain(t.questions.archiveShownNow);
  });

  it("an Unarchive without an answer (network) is told and reads the list again", async () => {
    unarchiveProject.mockRejectedValue(new TypeError("Failed to fetch"));
    await mount({ search: "?show=archived" });
    await press(unarchive("Old brand"));
    expect(notify.mock.calls[0]![0]).toMatchObject({ kind: "error" });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("after archiving the last active project the focus goes to the Archived tile", async () => {
    archiveProject.mockResolvedValue({});
    await mount({ projects: [apps, old] });
    await press(
      (await openMenu("Mobile apps")).find((i) => i.textContent === t.archive)!,
    );
    await press(dialogButton(t.questions.archiveConfirm)!);
    await act(async () =>
      setProjects([{ ...apps, archivedAt: "2026-12-20T10:00:00.000Z" }, old]),
    );
    await settle(60);
    const tile = document.activeElement as HTMLElement;
    expect(tile.getAttribute("aria-pressed")).toBe("false");
    expect(tile.textContent).toContain(t.tiles.archived);
  });
});
