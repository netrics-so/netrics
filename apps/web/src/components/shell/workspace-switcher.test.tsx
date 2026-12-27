// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mountI18n, renderI18n, settled } from "@/lib/i18n/test-render";
import {
  NotifyProvider,
  useNoticeView,
  type NoticeView,
} from "@/lib/notify/notify-provider";

import { useProjectSwitch } from "./use-project-switch";
import {
  WorkspaceSwitcher as Bare,
  type WorkspaceSwitcherProps as BareProps,
} from "./workspace-switcher";

/** As AppShell renders it: with a project switch of its own here. */
type WorkspaceSwitcherProps = Omit<BareProps, "project"> & {
  activeProjectId: string | null;
};
function WorkspaceSwitcher({
  activeProjectId,
  ...props
}: WorkspaceSwitcherProps) {
  const project = useProjectSwitch(props.currentId, activeProjectId);
  return <Bare {...props} project={project} />;
}

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh, replace: () => {} }),
}));

const setActiveProject = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  setActiveProject: (...args: unknown[]) => setActiveProject(...args),
}));

const openNewWorkspace = vi.fn();
vi.mock("./new-workspace-flyout", () => ({
  useNewWorkspaceFlyout: () => ({ open: openNewWorkspace }),
}));

const { ApiError } = await import("@/lib/api");

const W = "w1";
const props: WorkspaceSwitcherProps = {
  workspaces: [
    { id: W, name: "Acme Studio" },
    { id: "w2", name: "beta lab" },
  ],
  currentId: W,
  projects: [{ id: "p1", name: "Marketing" }],
  activeProjectId: null,
  minimized: false,
};

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  refresh.mockReset();
  setActiveProject.mockReset();
  openNewWorkspace.mockReset();
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

const trigger = () =>
  document.querySelector<HTMLElement>('[data-testid="workspace-switcher"]')!;
const popover = () =>
  document.querySelector<HTMLElement>(
    '[data-testid="workspace-switcher-popover"]',
  );
const row = (name: string) =>
  Array.from(
    document.querySelectorAll<HTMLElement>('[data-slot="popover-item"]'),
  ).find(
    // A workspace row starts with its initial.
    (element) =>
      element.textContent === name ||
      element.textContent === name[0]!.toUpperCase() + name,
  )!;

/** Until the switcher has settled (lib/i18n/test-render: a condition). */
const settle = async () => expect(await settled()).toBe(true);

let notices: NoticeView;
function NoticeProbe() {
  notices = useNoticeView();
  return null;
}

async function open(
  overrides: Partial<WorkspaceSwitcherProps> = {},
  { notify = false } = {},
) {
  const switcher = <WorkspaceSwitcher {...props} {...overrides} />;
  ({ unmount } = await mountI18n(
    notify ? (
      <NotifyProvider>
        {switcher}
        <NoticeProbe />
      </NotifyProvider>
    ) : (
      switcher
    ),
  ));
  await act(async () => trigger().click());
  await settle();
}

describe("WorkspaceSwitcher's one tooltip", () => {
  /** jsdom has no layout: the lines named in `cut` report themselves cut. */
  async function render(
    cut: string[],
    overrides: Partial<WorkspaceSwitcherProps> = {},
  ) {
    const scroll = vi
      .spyOn(HTMLElement.prototype, "scrollWidth", "get")
      .mockImplementation(function (this: HTMLElement) {
        return cut.includes(this.dataset.testid ?? "") ? 400 : 0;
      });
    const client = vi
      .spyOn(HTMLElement.prototype, "clientWidth", "get")
      .mockReturnValue(120);
    try {
      ({ unmount } = await mountI18n(
        <WorkspaceSwitcher {...props} activeProjectId="p1" {...overrides} />,
      ));
      await settle();
      // Hover both lines (a native title would appear now), then focus
      // the trigger (its Tooltip would open now).
      for (const id of [
        "workspace-switcher-name",
        "workspace-switcher-context",
      ]) {
        const line = document.querySelector(`[data-testid="${id}"]`)!;
        await act(async () => {
          line.dispatchEvent(new MouseEvent("pointerover", { bubbles: true }));
        });
        expect(line.hasAttribute("title"), `${id} has no title`).toBe(false);
      }
      await act(async () => {
        trigger().focus();
        trigger().dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
      });
      await settle();
    } finally {
      scroll.mockRestore();
      client.mockRestore();
    }
    // Its accessible name stays its text, whether a tooltip shows or not:
    // the tooltip adds no name and no description.
    expect(trigger().textContent).toContain(
      "Acme Studio, Marketing: switch workspace or project",
    );
    for (const attribute of [
      "aria-label",
      "aria-labelledby",
      "aria-describedby",
    ])
      expect(trigger().hasAttribute(attribute), attribute).toBe(false);
    return document.querySelector('[data-testid="workspace-switcher-tooltip"]')
      ?.textContent;
  }

  it("nothing cut, menu expanded: no tooltip", async () => {
    expect(await render([])).toBeUndefined();
  });

  it("minimized: the tooltip shows the name and the context line", async () => {
    expect(await render([], { minimized: true })).toBe("Acme StudioMarketing");
  });

  it("the name cut: the tooltip shows both lines", async () => {
    expect(await render(["workspace-switcher-name"])).toBe(
      "Acme StudioMarketing",
    );
  });

  it("the context line cut: the tooltip shows both lines, no native title", async () => {
    expect(await render(["workspace-switcher-context"])).toBe(
      "Acme StudioMarketing",
    );
  });
});

describe("WorkspaceSwitcher", () => {
  it("shows the workspace, its initial and the active project", () => {
    const html = renderI18n(
      <WorkspaceSwitcher {...props} activeProjectId="p1" />,
    );
    expect(html).toContain(
      ">Acme Studio, Marketing: switch workspace or project</span>",
    );
    expect(html).toMatch(/data-testid="workspace-switcher-initial"[^>]*>A</);
    const none = renderI18n(<WorkspaceSwitcher {...props} projects={[]} />);
    expect(none).toContain(">Acme Studio, Workspace: switch");
  });

  it("lists the workspaces and projects, the current ones marked", async () => {
    await open();
    expect(popover()!.getAttribute("aria-label")).toBe(
      "Workspaces and projects",
    );
    expect(row("Acme Studio").getAttribute("aria-current")).toBe("true");
    expect(row("Acme Studio").getAttribute("href")).toBe("/workspaces/w1");
    expect(row("beta lab").hasAttribute("aria-current")).toBe(false);
    // The shell's flyout, not a link to /?new=1.
    expect(row("New workspace").tagName).toBe("BUTTON");
    expect(row("New workspace").hasAttribute("href")).toBe(false);
    expect(row("All projects").getAttribute("aria-current")).toBe("true");
    expect(row("Marketing").tagName).toBe("BUTTON");
    expect(row("Manage projects").getAttribute("href")).toBe(
      "/workspaces/w1/settings/projects",
    );
  });

  it('"New workspace" closes the popover and opens the flyout', async () => {
    const leave = vi.fn();
    await open({ onNewWorkspace: leave });
    await act(async () => row("New workspace").click());
    await settle();
    expect(openNewWorkspace).toHaveBeenCalledOnce();
    // The phone drawer closes (AppShell passes its close).
    expect(leave).toHaveBeenCalledOnce();
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
  });

  it("without projects, offers only the way to them", async () => {
    await open({ projects: [] });
    expect(row("All projects")).toBeUndefined();
    expect(row("Manage projects")).toBeDefined();
  });

  it("chooses a project, refreshes and closes", async () => {
    setActiveProject.mockResolvedValue({});
    await open();
    await act(async () => row("Marketing").click());
    await settle();
    expect(setActiveProject).toHaveBeenCalledWith(W, "p1");
    expect(refresh).toHaveBeenCalledOnce();
    expect(trigger().textContent).toContain("Marketing: switch");
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
  });

  it("stays open and says why when the project was archived", async () => {
    setActiveProject.mockRejectedValue(new ApiError(409, "project_archived"));
    await open();
    await act(async () => row("Marketing").click());
    await settle();
    expect(popover()!.querySelector('[role="alert"]')!.textContent).toBe(
      "This project has been archived and can’t be chosen.",
    );
    expect(row("All projects").getAttribute("aria-current")).toBe("true");
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("says so when the switch failed otherwise", async () => {
    setActiveProject.mockRejectedValue(new Error("offline"));
    await open({ activeProjectId: "p1" });
    await act(async () => row("All projects").click());
    await settle();
    expect(popover()!.querySelector('[role="alert"]')!.textContent).toBe(
      "Could not switch the project. Try again.",
    );
    expect(row("Marketing").getAttribute("aria-current")).toBe("true");
  });

  it("keeps the reason when the only project was archived meanwhile", async () => {
    // The refresh after the refusal brings no project back to list.
    let setProjects: (
      next: WorkspaceSwitcherProps["projects"],
    ) => void = () => {};
    function Refreshed() {
      const [projects, set] = useState(props.projects);
      setProjects = set;
      return <WorkspaceSwitcher {...props} projects={projects} />;
    }
    refresh.mockImplementation(() => setProjects([]));
    setActiveProject.mockRejectedValue(new ApiError(409, "project_archived"));
    ({ unmount } = await mountI18n(<Refreshed />));
    await act(async () => trigger().click());
    await settle();
    await act(async () => row("Marketing").click());
    await settle();
    expect(row("All projects")).toBeUndefined();
    expect(popover()!.querySelector('[role="alert"]')!.textContent).toBe(
      "This project has been archived and can’t be chosen.",
    );
  });

  it("a refusal that arrives after closing is shown once, on the next open", async () => {
    let refuse: (reason: unknown) => void = () => {};
    setActiveProject.mockReturnValue(
      new Promise((_, reject) => (refuse = reject)),
    );
    await open();
    await act(async () => row("Marketing").click());
    await settle();
    expect(row("Marketing").getAttribute("aria-busy")).toBe("true");
    // Closed while it runs; then it is refused.
    await act(async () => trigger().click());
    await settle();
    expect(popover()).toBeNull();
    await act(async () => refuse(new Error("offline")));
    await settle();
    expect(popover()).toBeNull();
    // Next open: the reason, once.
    await act(async () => trigger().click());
    await settle();
    expect(popover()!.querySelector('[role="alert"]')!.textContent).toBe(
      "Could not switch the project. Try again.",
    );
    expect(row("All projects").getAttribute("aria-current")).toBe("true");
    await act(async () => trigger().click());
    await settle();
    await act(async () => trigger().click());
    await settle();
    expect(popover()!.querySelector('[role="alert"]')).toBeNull();
  });

  it("announces a refusal that arrives after closing in the search pill, once", async () => {
    let refuse: (reason: unknown) => void = () => {};
    setActiveProject.mockReturnValue(
      new Promise((_, reject) => (refuse = reject)),
    );
    await open({}, { notify: true });
    await act(async () => row("Marketing").click());
    await settle();
    await act(async () => trigger().click());
    await settle();
    expect(notices.current).toBeNull();
    await act(async () => refuse(new Error("offline")));
    await settle();
    expect(notices.current?.notice).toEqual({
      kind: "error",
      title: "Could not switch to Marketing",
    });
  });

  it("does not notify a refusal the open popover shows", async () => {
    setActiveProject.mockRejectedValue(new Error("offline"));
    await open({}, { notify: true });
    await act(async () => row("Marketing").click());
    await settle();
    expect(popover()!.querySelector('[role="alert"]')).not.toBeNull();
    expect(notices.current).toBeNull();
  });
});

describe("WorkspaceSwitcher, projects that could not be read (#1458)", () => {
  /** The switcher whose next refresh brings `next` (null: fails again). */
  async function unknown(next: WorkspaceSwitcherProps["projects"]) {
    let setProjects: (
      list: WorkspaceSwitcherProps["projects"],
    ) => void = () => {};
    function Refreshed() {
      const [projects, set] =
        useState<WorkspaceSwitcherProps["projects"]>(null);
      setProjects = set;
      return <WorkspaceSwitcher {...props} projects={projects} />;
    }
    refresh.mockImplementation(() => setProjects(next));
    ({ unmount } = await mountI18n(<Refreshed />));
    await act(async () => trigger().click());
    await settle();
  }
  const retry = () => row("Try again");

  it("a retry that works lists the projects and puts the focus on All projects", async () => {
    await unknown([{ id: "p1", name: "Marketing" }]);
    retry().focus();
    await act(async () => retry().click());
    await settle();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(row("Try again")).toBeUndefined();
    expect(document.activeElement).toBe(row("All projects"));
  });

  it("a retry that fails again says so once, as an alert", async () => {
    await unknown(null);
    // Opened, the line is there and quiet: nothing was asked yet.
    expect(popover()!.querySelector('[role="alert"]')).toBeNull();
    await act(async () => retry().click());
    await settle();
    const alerts = popover()!.querySelectorAll('[role="alert"]');
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.textContent).toBe("Projects could not be loaded.");
    // "Try again" stays, for another go.
    expect(retry()).toBeDefined();
  });

  it("closed and opened again after a failed retry, the line is quiet again: the failure is not said twice", async () => {
    await unknown(null);
    await act(async () => retry().click());
    await settle();
    expect(popover()!.querySelectorAll('[role="alert"]')).toHaveLength(1);
    await act(async () => trigger().click());
    await settle();
    expect(popover()).toBeNull();
    await act(async () => trigger().click());
    await settle();
    expect(popover()!.textContent).toContain("Projects could not be loaded.");
    expect(popover()!.querySelector('[role="alert"]')).toBeNull();
    // A retry that fails again says it again.
    await act(async () => retry().click());
    await settle();
    expect(popover()!.querySelectorAll('[role="alert"]')).toHaveLength(1);
  });

  it("a retry that works with no project to list puts the focus on Manage projects, not the page", async () => {
    await unknown([]);
    retry().focus();
    await act(async () => retry().click());
    await settle();
    expect(row("Try again")).toBeUndefined();
    expect(row("All projects")).toBeUndefined();
    expect(document.activeElement).toBe(row("Manage projects"));
  });
});
