"use client";

import Link from "next/link";
import { useMemo } from "react";

import type { MeResponse } from "@netrics/contracts";
import { Card } from "@netrics/ui/components/card";
import {
  chipLeastWidth,
  DataTable,
  DataTableName,
  type DataTableColumn,
} from "@netrics/ui/components/data-table";
import { EmptyState } from "@netrics/ui/components/empty-state";

import { overviewHref } from "@/lib/admin-links";
import { useLocale, useT } from "@/lib/i18n/client";

/*
 * The Workspaces card (spec "Account"): the person's memberships as a
 * compact DataTable, Workspace (the row's link to its Overview) and Role.
 * No leave action here: leaving is on Team, with the workspace's name
 * and members in sight. Declared here, beside the server page, because
 * columns hold functions.
 */

type Membership = MeResponse["memberships"][number];

export function WorkspacesCard({ memberships }: { memberships: Membership[] }) {
  const t = useT("account");
  const roles = useT("workspace.team.roleNames");
  const locale = useLocale();
  const columns = useMemo<DataTableColumn<Membership>[]>(
    () => [
      {
        id: "workspace",
        label: t("workspace"),
        role: "primary",
        cell: (row) => <DataTableName title={row.workspaceName} />,
        sortValue: (row) => row.workspaceName,
      },
      {
        id: "role",
        label: t("role"),
        minWidth: chipLeastWidth(
          (["owner", "admin", "editor", "viewer"] as const).map((role) =>
            roles(role),
          ),
        ),
        cell: (row) => roles(row.role),
      },
    ],
    [t, roles],
  );
  return (
    <Card title={t("memberships")}>
      <DataTable
        label={t("memberships")}
        columns={columns}
        rows={memberships}
        rowKey={(row) => row.workspaceId}
        rowLink={(row, content) => (
          <Link href={overviewHref(row.workspaceId)}>{content}</Link>
        )}
        locale={locale}
        empty={<EmptyState icon="workspace" title={t("noMemberships")} />}
      />
    </Card>
  );
}
