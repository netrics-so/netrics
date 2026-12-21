import { withQuery } from "./build-links";

/*
 * The Admin area's URLs (stage 4 of milestone 18): the Overview, Team,
 * Projects and Settings, with the parameters of their flyouts (each is
 * URL state of its page, useFlyoutParam). The one place they are
 * spelled. Pure; parameters without a value are left out, never written
 * empty.
 */

function adminPath(workspaceId: string, rest = ""): string {
  const base = `/workspaces/${encodeURIComponent(workspaceId)}`;
  return rest ? `${base}/${rest}` : base;
}

/** The workspace's Overview. */
export function overviewHref(workspaceId: string): string {
  return adminPath(workspaceId);
}

/**
 * The Team page: a member's flyout (`?member=<userId>`), the invite
 * flyout (`?invite=1`), a search (`?q=`).
 */
export function teamHref(
  workspaceId: string,
  options: { member?: string; invite?: boolean; q?: string } = {},
): string {
  return withQuery(adminPath(workspaceId, "team"), {
    member: options.member,
    invite: options.invite ? "1" : null,
    q: options.q,
  });
}

/**
 * The Projects page: the archived ones (`?show=archived`), a project's
 * flyout (`?project=<id>`, `new` for a new one).
 */
export function projectsHref(
  workspaceId: string,
  options: { show?: "archived"; project?: string } = {},
): string {
  return withQuery(adminPath(workspaceId, "settings/projects"), {
    show: options.show,
    project: options.project,
  });
}

/** The Settings page, or its danger card (`#delete-workspace`). */
export function settingsHref(
  workspaceId: string,
  anchor?: "delete-workspace",
): string {
  const path = adminPath(workspaceId, "settings");
  return anchor ? `${path}#${anchor}` : path;
}
