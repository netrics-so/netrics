import { can, type WorkspaceAction, type WorkspaceRole } from "@netrics/domain";

/**
 * Why a page's action is disabled for a role, or null when the role may:
 * a viewer gets the workspace's viewer hint (who can do it, and how to
 * ask), any other role the page's own reason.
 *
 *     roleReason(role, "dashboards:update", {
 *       viewer: viewerHint("text"),
 *       other: t("readOnly"),
 *     })
 */
export function roleReason(
  role: WorkspaceRole,
  action: WorkspaceAction,
  reasons: { viewer: string; other: string },
): string | null {
  if (can(role, action)) return null;
  return role === "viewer" ? reasons.viewer : reasons.other;
}
