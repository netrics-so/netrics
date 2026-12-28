"use client";

import type { WorkspaceRole } from "@netrics/domain";

import { useT } from "@/lib/i18n/client";

/**
 * The Admin pages' header line, one pattern for Team, Projects and
 * Settings: what the page holds ("3 members, 1 invitation open",
 * "2 active, 1 archived", the workspace's name), then the reader's role
 * as a name of its own: "{subject}. Your role: {role}." (common
 * headerLine; the role from workspace.team.roleNames).
 */
export function useHeaderLine(subject: string, role: WorkspaceRole): string {
  const common = useT("common");
  const roles = useT("workspace.team.roleNames");
  return common("headerLine", { subject, role: roles(role) });
}
