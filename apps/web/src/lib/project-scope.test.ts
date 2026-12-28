import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  inPickerScope,
  inProject,
  navigationQuery,
  pickerQuery,
  projectChoices,
  projectQueryString,
  projectScope,
} from "./project-scope";

const A = "00000000-0000-4000-8000-0000000000aa";
const B = "00000000-0000-4000-8000-0000000000bb";
const ARCHIVED = "2026-11-14T00:00:00Z";
const projects = [
  { id: A, archivedAt: null },
  { id: B, archivedAt: null },
];
const withArchived = [
  { id: A, archivedAt: null },
  { id: B, archivedAt: ARCHIVED },
];
const scopeWithBArchived = projectScope(null, withArchived);

describe("project scope (#573)", () => {
  it("lists navigation by the active project, or everything not archived", () => {
    expect(navigationQuery(projectScope(null, projects))).toEqual({
      project: "all",
    });
    expect(navigationQuery(projectScope(A, projects))).toEqual({ project: A });
  });

  it("offers pickers the active project plus unassigned items", () => {
    expect(pickerQuery(projectScope(A, projects))).toEqual({
      project: A,
      unassigned: "include",
    });
    expect(pickerQuery(projectScope(null, projects))).toEqual({
      project: "all",
    });
  });

  it("treats an archived active project as All", () => {
    const scope = projectScope(B, withArchived);
    expect(scope.active).toBeNull();
    expect(navigationQuery(scope)).toEqual({ project: "all" });
  });

  it("decides picker scope for items that carry their project", () => {
    expect(
      inPickerScope(B, projectScope(null, [{ id: B, archivedAt: ARCHIVED }])),
    ).toBe(false);
    expect(inPickerScope(B, scopeWithBArchived, true)).toBe(true); // current value kept
    expect(inPickerScope(null, projectScope(A, projects))).toBe(true);
    expect(inPickerScope(A, projectScope(A, projects))).toBe(true);
    expect(inPickerScope(B, projectScope(A, projects))).toBe(false);
    expect(inPickerScope(B, projectScope(null, projects))).toBe(true);
  });

  it("no picker treats an unknown project list as empty (#1458)", () => {
    // null: the list could not be read (or is not read yet).
    const unknown = projectScope(A, null);
    expect(unknown.active).toBe(A);
    // Not an empty set: which projects are archived is not known.
    expect(unknown.archived).toBeNull();
    // The server's queries need only the active project.
    expect(pickerQuery(unknown)).toEqual({
      project: A,
      unassigned: "include",
    });
    expect(navigationQuery(projectScope(null, null))).toEqual({
      project: "all",
    });
    // Nothing is hidden as archived on a guess.
    expect(inPickerScope(B, projectScope(null, null))).toBe(true);
    expect(inPickerScope(B, projectScope(A, null))).toBe(false);

    // And no caller writes an unknown list as an empty one.
    const offenders = webSources()
      .filter(({ text }) => UNKNOWN_AS_EMPTY.some((ban) => ban.test(text)))
      .map(({ path }) => path);
    expect(offenders).toEqual([]);
  });

  it("the guard above sees what it bans (self-test)", () => {
    const banned = [
      "navigationQuery(projectScope(membership.activeProjectId, []))",
      "projectScope(activeProjectId, projects ?? [])",
      "projectScope(\n  activeProjectId,\n  [],\n)",
      "projectScope(activeId(), [])",
      "listProjects(forwarded, workspaceId).catch(() => ({ projects: [] }))",
      "listProjects(forwarded, id).then((read) => read.projects, () => [])",
      "fetchProjects(workspaceId).catch((error) => [])",
      // Typed, and block-bodied handlers.
      "fetchProjects(workspaceId).catch((error: unknown) => [])",
      "fetchProjects(workspaceId).catch((): Project[] => [])",
      "listProjects(forwarded, workspaceId).catch(\n  (): { projects: Project[] } => ({ projects: [] }),\n)",
      "listProjects(forwarded, workspaceId).catch(() => {\n  return { projects: [] };\n})",
      "fetchProjects(workspaceId).catch((error: unknown) => {\n  report(error);\n  return [];\n})",
      "listProjects(forwarded, id).then((read) => read.projects, function () {\n  return [];\n})",
    ];
    for (const sample of banned)
      expect(
        UNKNOWN_AS_EMPTY.some((ban) => ban.test(sample)),
        sample,
      ).toBe(true);
    for (const allowed of [
      "projectScope(activeProjectId, projects)",
      "projectScope(activeProjectId, null)",
      "listProjects(forwarded, workspaceId).catch(() => null)",
      // A list that is not needed, not a failed read.
      "connectionParam ? listProjects(forwarded, workspaceId) : Promise.resolve({ projects: [] })",
      "listProjects(forwarded, id).then((read) => read.projects, () => null)",
      "listProjects(forwarded, workspaceId).catch(() => {\n  report();\n  return null;\n})",
      "fetchProjects(workspaceId).catch((): Project[] | null => null)",
    ])
      expect(
        UNKNOWN_AS_EMPTY.some((ban) => ban.test(allowed)),
        allowed,
      ).toBe(false);
    // It reads the app's sources, not nothing.
    expect(webSources().length).toBeGreaterThan(500);
  });

  it("offers projects that are not archived, plus the current one", () => {
    expect(projectChoices(withArchived, null).map((p) => p.id)).toEqual([A]);
    expect(projectChoices(withArchived, B).map((p) => p.id)).toEqual([A, B]);
    expect(projectChoices(withArchived, A).map((p) => p.id)).toEqual([A]);
  });

  it("writes the filter as a query string", () => {
    expect(projectQueryString(undefined)).toBe("");
    expect(projectQueryString({})).toBe("");
    expect(projectQueryString({ project: "all" })).toBe("?project=all");
    expect(projectQueryString({ project: A, unassigned: "include" })).toBe(
      `?project=${A}&unassigned=include`,
    );
  });

  it("starts new items in the active project (#573)", () => {
    expect(inProject({ template: "overview" }, A)).toEqual({
      template: "overview",
      projectId: A,
    });
    expect(inProject({ template: "overview" }, null)).toEqual({
      template: "overview",
    });
  });
});

/** A projects list passed to projectScope as `[]` or `… ?? []`. */
/** One argument, with calls in it one level deep (`activeId()`). */
const ARG = String.raw`(?:[^(),]|\([^()]*\))*?`;
/** A projects read's call, its arguments one level deep. */
const READ = String.raw`(?:listProjects|fetchProjects)\((?:[^()]|\([^()]*\))*\)`;
/** An empty list, bare or as a read's answer: `[]`, `({ projects: [] })`. */
const EMPTY = String.raw`\(?\s*(?:\{\s*projects\s*:\s*)?\[\s*\]`;
/**
 * A handler that answers an empty list: `() => []`, `() => ({ projects:
 * [] })`, with typed parameters or a return type, or a block body (an
 * arrow's or a function's) whose statements end in `return []`.
 */
const TO_EMPTY = String.raw`(?:(?:\([^)]*\)|\w+)(?:\s*:[^=;]{1,120}?)?\s*=>|function\s*\w*\s*\([^)]*\)(?:\s*:[^{;]{1,120}?)?)\s*(?:${EMPTY}|\{[^{}]{0,300}?\breturn\s+${EMPTY})`;

/**
 * An unknown projects list written as an empty one: passed to
 * projectScope as `[]` or `… ?? []`, or a failed projects read turned
 * into `[]` (`.catch(() => ({ projects: [] }))`, or the same as the
 * rejection handler of `.then`).
 */
const UNKNOWN_AS_EMPTY = [
  new RegExp(String.raw`projectScope\(\s*${ARG},\s*\[\s*\]\s*,?\s*\)`),
  new RegExp(
    String.raw`projectScope\(\s*${ARG},\s*${ARG}\?\?\s*\[\s*\]\s*,?\s*\)`,
  ),
  new RegExp(String.raw`${READ}\s*\.catch\(\s*${TO_EMPTY}`),
  new RegExp(String.raw`${READ}\s*\.then\([^;]{0,300}?,\s*${TO_EMPTY}`),
];

/** Every source file of the web app but tests. */
function webSources(): { path: string; text: string }[] {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const walk = (folder: string): string[] =>
    readdirSync(folder).flatMap((name) => {
      const path = join(folder, name);
      if (statSync(path).isDirectory()) return walk(path);
      return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
    });
  return walk(root).map((path) => ({
    path: relative(root, path),
    text: readFileSync(path, "utf8"),
  }));
}
