/*
 * The Projects page's URL state (spec "URL state, in one table"): the
 * tile (`?show=active|archived`, active without one) and the project
 * flyout (`?project=new|<id>`). Pure: what a URL asks for, whatever
 * arrives; an unknown `show` is the default.
 */

export type ProjectsShow = "active" | "archived";

export type ProjectsQuery = { show: ProjectsShow; project: string | null };

type Raw = string | string[] | undefined;

/** The first value of a parameter given once or more. */
function first(value: Raw): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function parseProjectsQuery(
  query: Record<string, string | string[] | undefined>,
): ProjectsQuery {
  const project = first(query.project)?.trim() ?? "";
  return {
    show: first(query.show) === "archived" ? "archived" : "active",
    project: project === "" ? null : project,
  };
}

/** The list's own parameter, as useListQuery writes it (none for active). */
export function projectsQueryParams(query: {
  show: ProjectsShow;
}): Record<string, string | null> {
  return { show: query.show === "archived" ? "archived" : null };
}
