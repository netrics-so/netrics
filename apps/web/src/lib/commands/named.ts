import type { WorkspaceRole } from "@netrics/domain";

import {
  ApiError,
  fetchConnections,
  fetchDashboards,
  fetchDevices,
  fetchGoals,
  fetchMembers,
} from "@/lib/api";
import { isScreenOnline, workspacePath } from "@/lib/app-nav";
import { goalHref } from "@/lib/build-links";
import type { ProjectList } from "@/lib/project-scope";

import type { Command } from "./registry";

/*
 * The palette's named things (spec "Command palette"): dashboards,
 * sources, screens, goals, team members, projects and workspaces. The
 * lists come from the list endpoints the app already has, once, when the
 * palette first opens (loadNamedThings); the projects and workspaces are
 * the shell's own (it has them for the workspace switcher). namedCommands
 * is pure: what each thing opens, its hint, what it is found by.
 *
 * Every project's dashboards and sources are listed (jumping to one is
 * not narrowed by the active project). Screens, goals and people have no
 * page of their own yet: they open their list.
 */

type Named = { id: string; name: string };

export interface NamedThings {
  dashboards: { id: string; name: string; projectId: string | null }[];
  sources: { id: string; name: string; connectorName: string }[];
  screens: {
    id: string;
    name: string;
    lastSeenAt: string | null;
    revokedAt: string | null;
  }[];
  goals: Named[];
  people: {
    userId: string;
    displayName: string;
    email: string;
    role: WorkspaceRole;
  }[];
}

export const NO_NAMED_THINGS: NamedThings = {
  dashboards: [],
  sources: [],
  screens: [],
  goals: [],
  people: [],
};

export interface NamedLabels {
  allProjects: string;
  /** The hint of the active project. */
  activeProject: string;
  online: string;
  offline: string;
  role(role: WorkspaceRole): string;
}

export interface NamedContext {
  workspaceId: string;
  things: NamedThings;
  /**
   * The workspace's projects that are not archived; null when they could
   * not be read: no project to switch to then (the switcher says why).
   */
  projects: ProjectList<Named>;
  activeProjectId: string | null;
  /** The user's workspaces; the current one is left out. */
  workspaces: readonly Named[];
  labels: NamedLabels;
  actions: {
    navigate(href: string): void;
    /** Makes a project the active one (null: All projects); its name for messages. */
    switchProject(projectId: string | null, name: string): void;
  };
  /** For a screen's online hint; defaults to now. */
  now?: number;
}

export function namedCommands(ctx: NamedContext): Command[] {
  const { workspaceId, things, labels, actions } = ctx;
  const at = (route: string) => workspacePath(workspaceId, route);
  const go = (href: string) => () => actions.navigate(href);
  const now = ctx.now ?? Date.now();
  const known = ctx.projects;
  const projectNames = new Map(known?.map((p) => [p.id, p.name]));

  const projects: Command[] =
    known === null || known.length === 0
      ? []
      : [
          { id: null, name: labels.allProjects },
          ...known.map(({ id, name }) => ({ id, name })),
        ].map(({ id, name }) => ({
          id: `project:${id ?? "all"}`,
          group: "projects" as const,
          label: name,
          icon: "folder" as const,
          ...(id !== null && id === ctx.activeProjectId
            ? { hint: labels.activeProject }
            : {}),
          run: () => actions.switchProject(id, name),
        }));

  return [
    ...things.dashboards.map((dashboard): Command => {
      const project = dashboard.projectId
        ? projectNames.get(dashboard.projectId)
        : undefined;
      return {
        id: `dashboard:${dashboard.id}`,
        group: "dashboards",
        label: dashboard.name,
        icon: "dashboard",
        ...(project ? { hint: project } : {}),
        run: go(at(`dashboards/${dashboard.id}`)),
      };
    }),
    ...things.sources.map((source): Command => ({
      id: `source:${source.id}`,
      group: "sources",
      label: source.name,
      hint: source.connectorName,
      icon: "plug",
      run: go(at(`connections/${source.id}`)),
    })),
    ...things.screens
      .filter((screen) => screen.revokedAt === null)
      .map((screen): Command => ({
        id: `screen:${screen.id}`,
        group: "screens",
        label: screen.name,
        hint: isScreenOnline(screen, now) ? labels.online : labels.offline,
        icon: "screen",
        run: go(at("screens")),
      })),
    ...things.goals.map((goal): Command => ({
      id: `goal:${goal.id}`,
      group: "goals",
      label: goal.name,
      icon: "goal",
      // The goal itself: its flyout on the Goals page.
      run: go(goalHref(workspaceId, goal.id)),
    })),
    ...things.people.map((person): Command => ({
      id: `person:${person.userId}`,
      group: "people",
      label: person.displayName,
      hint: labels.role(person.role),
      icon: "account",
      keywords: [person.email],
      run: go(at("team")),
    })),
    ...projects,
    ...ctx.workspaces
      .filter((workspace) => workspace.id !== workspaceId)
      .map((workspace): Command => ({
        id: `workspace:${workspace.id}`,
        group: "workspaces",
        label: workspace.name,
        icon: "workspace",
        run: go(workspacePath(workspace.id)),
      })),
  ];
}

/** How each list is read; the browser's API by default (tests pass their own). */
export interface NamedFetchers {
  dashboards(workspaceId: string): Promise<NamedThings["dashboards"]>;
  sources(workspaceId: string): Promise<NamedThings["sources"]>;
  screens(workspaceId: string): Promise<NamedThings["screens"]>;
  goals(workspaceId: string): Promise<NamedThings["goals"]>;
  people(workspaceId: string): Promise<NamedThings["people"]>;
}

const API_FETCHERS: NamedFetchers = {
  dashboards: async (id) => (await fetchDashboards(id)).dashboards,
  sources: async (id) => (await fetchConnections(id)).connections,
  screens: async (id) => (await fetchDevices(id)).devices,
  goals: async (id) => (await fetchGoals(id)).goals,
  people: async (id) => (await fetchMembers(id)).members,
};

/**
 * Reads the lists the member may read (screens only with viewDevices: no
 * request that would be refused). A list that fails is empty and named in
 * `failedLists` (`failed` says whether any did: the palette's one-line
 * note); a refusal (403) is not a failure, it is simply nothing to show.
 */
export async function loadNamedThings(
  workspaceId: string,
  permissions: { viewDevices: boolean },
  fetchers: NamedFetchers = API_FETCHERS,
): Promise<NamedLoad> {
  const failedLists: (keyof NamedThings)[] = [];
  const read = async <K extends keyof NamedThings>(
    key: K,
    allowed = true,
  ): Promise<NamedThings[K]> => {
    if (!allowed) return [] as NamedThings[K];
    try {
      return (await fetchers[key](workspaceId)) as NamedThings[K];
    } catch (cause) {
      if (!(cause instanceof ApiError && cause.status === 403))
        failedLists.push(key);
      return [] as NamedThings[K];
    }
  };
  const [dashboards, sources, screens, goals, people] = await Promise.all([
    read("dashboards"),
    read("sources"),
    read("screens", permissions.viewDevices),
    read("goals"),
    read("people"),
  ]);
  return {
    things: { dashboards, sources, screens, goals, people },
    failed: failedLists.length > 0,
    failedLists,
  };
}

/** One reading of the named things. */
export interface NamedLoad {
  things: NamedThings;
  failed: boolean;
  /** The lists that could not be read (empty in `things`). */
  failedLists: (keyof NamedThings)[];
}
