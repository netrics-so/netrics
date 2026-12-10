"use client";

import type { ConnectionAuthState, ConnectionHealth } from "@netrics/contracts";
import { Button } from "@netrics/ui/components/button";
import {
  DataTable,
  DataTableName,
  type DataTableColumn,
} from "@netrics/ui/components/data-table";
import { DropdownMenuItem } from "@netrics/ui/components/dropdown-menu";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { Spinner } from "@netrics/ui/components/spinner";
import {
  StatTile,
  StatTileGroup,
  type StatTileTone,
} from "@netrics/ui/components/stat-tile";
import { Toolbar } from "@netrics/ui/components/toolbar";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useDeferredValue, useMemo, useState } from "react";

import { ConnectionStatusChip } from "@/components/data-area/connection-status-chip";
import { ConnectorMark } from "@/components/data-area/connector-mark";
import { RelativeTime } from "@/components/data-area/relative-time";
import { useLocale, useT } from "@/lib/i18n/client";

import {
  filterSources,
  SOURCE_FILTERS,
  sourceCounts,
  sourceFilterOf,
  sourcesHref,
  type SourceFilter,
  type SourceQuery,
} from "./source-filters";

/*
 * The Connected list's client parts (spec "List page", plan Task 12): the
 * filter tiles, the toolbar with the search, and the sources table. The
 * server page loads the workspace's sources (of the active project) as
 * serialisable rows; the list is whole, so filter, search and sort run
 * here, and the tiles and the table count the same rows (a pressed
 * tile's figure is the table's total). Filter and search are mirrored to
 * the URL (`?filter=&q=`) by history.replaceState: linkable and kept on
 * reload, without a server round trip or a history entry per keystroke.
 */

/** A source as the list shows it; serialisable, from the server page. */
export type SourceRow = {
  id: string;
  name: string;
  connectorName: string;
  /** "1.4.0", or "v3" for a custom API. */
  version: string;
  logo: string | null;
  setupPending: boolean;
  state: {
    health: ConnectionHealth;
    authState: ConnectionAuthState;
    lastSuccessAt: string | null;
    nextDueAt: string | null;
    rateLimitedUntil: string | null;
  };
};

const TILE_TONES: Record<SourceFilter, StatTileTone> = {
  all: "default",
  healthy: "ok",
  attention: "error",
  setup: "default",
};

/** Status sorts the problems first, then setups, then healthy ones. */
const STATUS_ORDER: Record<Exclude<SourceFilter, "all">, number> = {
  attention: 0,
  setup: 1,
  healthy: 2,
};

function useListText() {
  return useT("sources.connectedList");
}

const connectionHref = (workspaceId: string, id: string, tab?: string) =>
  `/workspaces/${workspaceId}/connections/${id}${tab ? `?tab=${tab}` : ""}`;

/** When the next sync runs: paused while credentials fail, none before setup. */
function NextSync({ row, locale }: { row: SourceRow; locale: string }) {
  const t = useT("formats.nextSync");
  if (row.setupPending) return <>—</>;
  if (row.state.authState === "needs_reauthorization")
    return <>{t("pausedReconnect")}</>;
  if (row.state.authState === "auth_failed")
    return <>{t("pausedCredentials")}</>;
  return <RelativeTime value={row.state.nextDueAt} locale={locale} />;
}

/** The columns; the same for the table and its skeleton. */
function useColumns(): DataTableColumn<SourceRow>[] {
  const t = useListText();
  const locale = useLocale();
  return useMemo(
    () => [
      {
        id: "name",
        header: t("columns.name"),
        role: "primary",
        priority: "always",
        cell: (row) => (
          <DataTableName
            icon={<ConnectorMark name={row.connectorName} logo={row.logo} />}
            title={row.name}
          />
        ),
        sortValue: (row) => row.name,
      },
      {
        id: "connector",
        header: t("columns.connector"),
        // From 1020 px: between the phone and narrow breakpoints the name
        // and the status fill the frame (on phones the connector is in
        // the second line).
        priority: "low",
        cell: (row) => `${row.connectorName} ${row.version}`,
        truncate: (row) => `${row.connectorName} ${row.version}`,
      },
      {
        id: "status",
        header: t("columns.status"),
        role: "status",
        cell: (row) => (
          <ConnectionStatusChip
            health={row.state.health}
            setupPending={row.setupPending}
            rateLimitedUntil={row.state.rateLimitedUntil}
            connectorName={row.connectorName}
          />
        ),
        sortValue: (row) => STATUS_ORDER[sourceFilterOf(row)],
      },
      {
        id: "lastSuccess",
        header: t("columns.lastSuccess"),
        priority: "low",
        cell: (row) => (
          <RelativeTime value={row.state.lastSuccessAt} locale={locale} />
        ),
        sortValue: (row) =>
          row.state.lastSuccessAt === null
            ? null
            : Date.parse(row.state.lastSuccessAt),
      },
      {
        id: "nextSync",
        header: t("columns.nextSync"),
        priority: "low",
        cell: (row) => <NextSync row={row} locale={locale} />,
      },
    ],
    [t, locale],
  );
}

/**
 * The page's body: tiles, toolbar and table, or only the table with the
 * first-use empty state while the workspace has no source.
 */
export function ConnectedList({
  workspaceId,
  rows,
  initial,
  canCreate,
}: {
  workspaceId: string;
  rows: SourceRow[];
  /** The filter and search of the URL the page was loaded with. */
  initial: SourceQuery;
  canCreate: boolean;
}) {
  const t = useListText();
  const locale = useLocale();
  const pathname = usePathname();
  const [query, setQuery] = useState<SourceQuery>(initial);
  // Typing stays quick in a long list: the rows follow a moment later.
  const search = useDeferredValue(query.search);
  const counts = useMemo(() => sourceCounts(rows, search), [rows, search]);
  const shown = useMemo(
    () => filterSources(rows, query.filter, search),
    [rows, query.filter, search],
  );
  const columns = useColumns();
  const number = new Intl.NumberFormat(locale);

  const change = (next: SourceQuery) => {
    setQuery(next);
    window.history.replaceState(
      window.history.state,
      "",
      sourcesHref(pathname, window.location.search, next),
    );
  };
  // A single choice: pressing the chosen tile again goes back to All.
  const choose = (filter: SourceFilter) => {
    if (filter !== query.filter) change({ ...query, filter });
  };
  const filtered = query.filter !== "all" || query.search.trim() !== "";
  const hasSources = rows.length > 0;

  const empty = !hasSources ? (
    <EmptyState
      icon="plug"
      title={t("emptyTitle")}
      description={t("emptyDescription")}
      action={
        canCreate ? (
          <Button icon="plus" asChild>
            <Link href={`/workspaces/${workspaceId}/connections/new`}>
              {t("addSource")}
            </Link>
          </Button>
        ) : undefined
      }
    />
  ) : (
    <EmptyState
      icon="search"
      title={t("filteredTitle")}
      description={t("filteredDescription")}
      action={
        <Button
          variant="secondary"
          onClick={() => change({ filter: "all", search: "" })}
        >
          {t("clearFilters")}
        </Button>
      }
    />
  );

  return (
    <>
      {hasSources ? (
        <>
          <StatTileGroup label={t("tilesLabel")}>
            {(["all", ...SOURCE_FILTERS] as const).map((filter) => (
              <StatTile
                key={filter}
                label={t(`tiles.${filter}`)}
                value={number.format(counts[filter])}
                description={t(`tileDescriptions.${filter}`)}
                tone={TILE_TONES[filter]}
                pressed={query.filter === filter}
                onPressedChange={(on) => choose(on ? filter : "all")}
              />
            ))}
          </StatTileGroup>
          <Toolbar
            label={t("toolbarLabel")}
            search={{
              value: query.search,
              onValueChange: (value) => change({ ...query, search: value }),
              label: t("searchLabel"),
              placeholder: t("searchPlaceholder"),
              clearLabel: t("clearSearch"),
            }}
            count={
              filtered
                ? t("countOf", {
                    shown: number.format(shown.length),
                    total: number.format(rows.length),
                  })
                : t("count", { count: rows.length })
            }
          />
        </>
      ) : null}
      <DataTable<SourceRow>
        label={t("tableLabel")}
        columns={columns}
        rows={shown}
        rowKey={(row) => row.id}
        locale={locale}
        defaultSort={{ columnId: "name", direction: "asc" }}
        rowLink={(row, content) => (
          <Link href={connectionHref(workspaceId, row.id)} prefetch={false}>
            {content}
          </Link>
        )}
        rowMenu={(row) => (
          <>
            <DropdownMenuItem
              icon="arrow-up-right"
              render={<Link href={connectionHref(workspaceId, row.id)} />}
            >
              {t("menu.open")}
            </DropdownMenuItem>
            <DropdownMenuItem
              icon="refresh"
              render={
                <Link href={connectionHref(workspaceId, row.id, "sync")} />
              }
            >
              {t("menu.sync")}
            </DropdownMenuItem>
            <DropdownMenuItem
              icon="settings"
              render={
                <Link href={connectionHref(workspaceId, row.id, "settings")} />
              }
            >
              {t("menu.settings")}
            </DropdownMenuItem>
          </>
        )}
        rowMenuLabel={(row) => t("menuLabel", { name: row.name })}
        phoneDetail={(row) =>
          row.state.lastSuccessAt ? (
            <>
              {row.connectorName}
              {" · "}
              <RelativeTime value={row.state.lastSuccessAt} locale={locale} />
            </>
          ) : (
            row.connectorName
          )
        }
        empty={empty}
      />
    </>
  );
}

/**
 * The Connected list while it loads, shaped like the page so nothing
 * jumps when it arrives: the tiles without figures, the toolbar and the
 * table's skeleton rows.
 */
export function ConnectedListSkeleton() {
  const t = useListText();
  const columns = useColumns();
  return (
    <>
      <StatTileGroup label={t("tilesLabel")} aria-busy="true">
        {(["all", ...SOURCE_FILTERS] as const).map((filter) => (
          <StatTile
            key={filter}
            label={t(`tiles.${filter}`)}
            value="–"
            description={t(`tileDescriptions.${filter}`)}
            tone={TILE_TONES[filter]}
          />
        ))}
      </StatTileGroup>
      <Toolbar
        label={t("toolbarLabel")}
        search={{
          value: "",
          onValueChange: () => {},
          label: t("searchLabel"),
          placeholder: t("searchPlaceholder"),
          clearLabel: t("clearSearch"),
        }}
        actions={<Spinner label={t("loading")} />}
      />
      <DataTable<SourceRow>
        label={t("tableLabel")}
        columns={columns}
        rows={[]}
        rowKey={(row) => row.id}
        // The menu column too, so the rows keep their shape.
        rowMenu={() => null}
        rowMenuLabel={() => ""}
        loading
        loadingRows={6}
        empty={null}
      />
    </>
  );
}
