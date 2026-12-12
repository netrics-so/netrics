"use client";

import type { ConnectionHealth } from "@netrics/contracts";
import { Button } from "@netrics/ui/components/button";
import {
  DataTable,
  DataTableName,
  type DataTableColumn,
} from "@netrics/ui/components/data-table";
import { DropdownMenuItem } from "@netrics/ui/components/dropdown-menu";
import { EmptyState } from "@netrics/ui/components/empty-state";
import Link from "next/link";
import { useMemo } from "react";

import {
  ConnectionStatusChip,
  useConnectionStatusWidth,
} from "@/components/data-area/connection-status-chip";
import { RelativeTime } from "@/components/data-area/relative-time";
import { useLocale, useT } from "@/lib/i18n/client";

/** A connection of the custom API as its tab shows it; serialisable. */
export type DefinitionConnectionRow = {
  id: string;
  name: string;
  /** The definition version it reads. */
  version: number;
  updateAvailable: boolean;
  setupPending: boolean;
  health: ConnectionHealth;
  lastSuccessAt: string | null;
  rateLimitedUntil: string | null;
};

/**
 * A custom API's Connections tab (#808, plan Task 20): its connections
 * as the Connected list shows a source (name, status chip, last sync),
 * with the definition version each reads and "Update available" as the
 * row's detail line. A row opens the connection's page; its menu adds "Review
 * update" where one is offered and the member may take it. Without any,
 * the empty state offers Connect (`connectHref`, for members who may).
 */
export function DefinitionConnections({
  workspaceId,
  connections,
  canUpdate,
  connectorName,
  connectHref,
}: {
  workspaceId: string;
  connections: DefinitionConnectionRow[];
  canUpdate: boolean;
  /** The definition's name: the chip's wording for a connector. */
  connectorName: string;
  /** Connect, for a member who may connect it; null hides it. */
  connectHref: string | null;
}) {
  const t = useT("customApi.connections");
  const statusWidth = useConnectionStatusWidth();
  const menu = useT("customApi.menu");
  const locale = useLocale();
  const href = (id: string) => `/workspaces/${workspaceId}/connections/${id}`;
  const columns = useMemo<DataTableColumn<DefinitionConnectionRow>[]>(
    () => [
      {
        id: "name",
        header: t("columns.name"),
        role: "primary",
        priority: "always",
        cell: (row) => <DataTableName title={row.name} />,
        sortValue: (row) => row.name,
      },
      {
        id: "status",
        header: t("columns.status"),
        role: "status",
        minWidth: statusWidth,
        cell: (row) => (
          <ConnectionStatusChip
            health={row.health}
            setupPending={row.setupPending}
            rateLimitedUntil={row.rateLimitedUntil}
            connectorName={connectorName}
          />
        ),
      },
      {
        id: "lastSync",
        header: t("columns.lastSync"),
        // One line of one width before and after hydration (#1140).
        minWidth: 9.5,
        maxWidth: 9.5,
        omittable: true,
        cell: (row) => (
          <RelativeTime
            value={row.lastSuccessAt}
            locale={locale}
            initial="date"
          />
        ),
        sortValue: (row) =>
          row.lastSuccessAt === null ? null : Date.parse(row.lastSuccessAt),
      },
      {
        id: "version",
        header: t("columns.version"),
        align: "end",
        priority: "low",
        cell: (row) => t("version", { version: row.version }),
        sortValue: (row) => row.version,
      },
    ],
    [t, statusWidth, locale, connectorName],
  );
  return (
    <DataTable<DefinitionConnectionRow>
      label={t("tableLabel")}
      columns={columns}
      rows={connections}
      rowKey={(row) => row.id}
      locale={locale}
      defaultSort={{ columnId: "name", direction: "asc" }}
      rowLink={(row, content) => (
        <Link href={href(row.id)} prefetch={false}>
          {content}
        </Link>
      )}
      rowMenu={(row) => (
        <>
          <DropdownMenuItem
            icon="arrow-up-right"
            render={<Link href={href(row.id)} />}
          >
            {t("open")}
          </DropdownMenuItem>
          {row.updateAvailable && canUpdate ? (
            <DropdownMenuItem
              icon="refresh"
              render={<Link href={`${href(row.id)}/custom-api-update`} />}
            >
              {t("review")}
            </DropdownMenuItem>
          ) : null}
        </>
      )}
      rowMenuLabel={(row) => t("menuLabel", { name: row.name })}
      // Under the row at every width, wrapping, never cut: on a phone the
      // stacked row's name line can be cut beside a long status chip
      // (#1160), this notice is not.
      rowDetail={(row) => (row.updateAvailable ? t("updateAvailable") : null)}
      phoneDetail={(row) =>
        row.lastSuccessAt ? (
          <RelativeTime
            value={row.lastSuccessAt}
            locale={locale}
            initial="date"
          />
        ) : null
      }
      empty={
        <EmptyState
          icon="plug"
          title={t("empty")}
          description={t("emptyDescription")}
          action={
            connectHref ? (
              <Button icon="plug" asChild>
                <Link href={connectHref}>{menu("connect")}</Link>
              </Button>
            ) : undefined
          }
        />
      }
    />
  );
}
