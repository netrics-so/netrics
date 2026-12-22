/*
 * The Projects page's rules (spec "Projects"), pure: what a typed name
 * is, and what each project holds.
 */

/** A project's name holds at most this many characters (the API's rule). */
export const PROJECT_NAME_MAX = 100;

/**
 * A project name as typed: trimmed, 1 to 100 characters (the API's
 * `nameSchema`, so the field says what the server would refuse). A name of
 * spaces only is "empty".
 */
export function projectName(
  value: string,
): { name: string } | { error: "empty" | "too-long" } {
  const name = value.trim();
  if (name === "") return { error: "empty" };
  if (name.length > PROJECT_NAME_MAX) return { error: "too-long" };
  return { name };
}

/** What a project holds; null: a list could not be read. */
export type ProjectContents = { dashboards: number; sources: number } | null;

/**
 * The dashboards and sources of each project in `projectIds`, from the two
 * lists without a project filter (they carry `projectId`). Items without a
 * project, or of a project not asked for, count nowhere. Every project's
 * contents are null when either list is null (it could not be read): a
 * count from one list alone would read as a fact.
 */
export function projectContents(
  projectIds: readonly string[],
  dashboards: readonly { projectId: string | null }[] | null,
  connections: readonly { projectId: string | null }[] | null,
): Map<string, ProjectContents> {
  const contents = new Map<string, ProjectContents>();
  if (dashboards === null || connections === null) {
    for (const id of projectIds) contents.set(id, null);
    return contents;
  }
  const counts = new Map(
    projectIds.map((id) => [id, { dashboards: 0, sources: 0 }]),
  );
  for (const { projectId } of dashboards) {
    const count = projectId === null ? undefined : counts.get(projectId);
    if (count) count.dashboards += 1;
  }
  for (const { projectId } of connections) {
    const count = projectId === null ? undefined : counts.get(projectId);
    if (count) count.sources += 1;
  }
  for (const [id, count] of counts) contents.set(id, count);
  return contents;
}
