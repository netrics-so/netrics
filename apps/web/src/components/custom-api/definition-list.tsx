"use client";

import type { CustomApiDefinitionSummary } from "@netrics/contracts";
import { Button } from "@netrics/ui/components/button";
import {
  chipLeastWidth,
  DataTable,
  DataTableName,
  type DataTableColumn,
} from "@netrics/ui/components/data-table";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { PageAction, PageHeader } from "@netrics/ui/components/page-header";
import { Skeleton } from "@netrics/ui/components/skeleton";
import { Spinner } from "@netrics/ui/components/spinner";
import { StatusChip } from "@netrics/ui/components/status-chip";
import { Switch } from "@netrics/ui/components/switch";
import { Toolbar } from "@netrics/ui/components/toolbar";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  RELATIVE_TIME_LEAST_WIDTH,
  RelativeTime,
} from "@/components/data-area/relative-time";
import { searchKey } from "@/components/data-area/search-key";
import { useUrlState } from "@/components/data-area/use-url-state";
import { useLocale, useT } from "@/lib/i18n/client";

import {
  DefinitionMenuItems,
  rowPath,
  useDefinitionActions,
  type DefinitionAccess,
} from "./definition-actions";
import { ImportDefinition } from "./import-definition";

/*
 * The Custom APIs list (plan Task 20, spec "List page"): the page header
 * with "Build a custom API" and "Import", a toolbar with the search and
 * "Show archived", and the table. Columns: Name (the row link, the widest
 * column), Version, Connections, Updated (gives way first) and Status
 * ("Archived", or "In use" while connections read it; no chip for an
 * unused one). Each row's menu: Open, Connect, Export, Restore a version,
 * Archive (definition-actions.tsx, the same as the page's header).
 *
 * A draft (#1188) is marked "Draft" and has no version ("–"); its row
 * opens the builder where it was left, its menu has Continue and Delete
 * draft. Archived drafts do not exist, so "Show archived" leaves them be.
 *
 * Search and "Show archived" are URL state (`?q=&archived=1`), written in
 * place (useUrlState().shallow), like the Connected list's filters.
 * Archived definitions are hidden until "Show archived" is on.
 *
 * Updated says the same words on the server and in the browser (#1140,
 * RelativeTime), on one line, in a column that holds the longest
 * (RELATIVE_TIME_LEAST_WIDTH), so no row or column moves.
 */

export type CustomApiListProps = {
  workspaceId: string;
  /** Every definition, archived ones included. */
  definitions: readonly CustomApiDefinitionSummary[];
  access: DefinitionAccess;
  /** Why Build and Import cannot be used (the role), or null. */
  createReason: string | null;
  projects: { id: string; name: string }[];
};

type Query = { search: string; archived: boolean };

function parseQuery(params: URLSearchParams): Query {
  return {
    search: params.get("q") ?? "",
    archived: params.get("archived") === "1",
  };
}

/** The rows a query shows: by name, archived ones only when asked. */
export function filterDefinitions(
  rows: readonly CustomApiDefinitionSummary[],
  query: Query,
): CustomApiDefinitionSummary[] {
  const wanted = searchKey(query.search.trim());
  return rows.filter(
    (row) =>
      (query.archived || row.archivedAt === null) &&
      (wanted === "" || searchKey(row.name).includes(wanted)),
  );
}

/**
 * "Clear filters": back to the defaults (no search, archived hidden),
 * with archived ones shown only when every definition is archived, so
 * the list never clears to nothing.
 */
export function clearedQuery(
  rows: readonly CustomApiDefinitionSummary[],
): Query {
  const defaults = { search: "", archived: false };
  return filterDefinitions(rows, defaults).length > 0
    ? defaults
    : { search: "", archived: true };
}

function useStatus() {
  const t = useT("customApi.list");
  return useCallback(
    (row: CustomApiDefinitionSummary) =>
      row.status === "draft"
        ? { label: t("status.draft"), tone: "neutral" as const, order: 3 }
        : row.archivedAt !== null
          ? { label: t("status.archived"), tone: "neutral" as const, order: 2 }
          : row.connectionCount > 0
            ? { label: t("status.inUse"), tone: "ok" as const, order: 0 }
            : null,
    [t],
  );
}

function useColumns(): DataTableColumn<CustomApiDefinitionSummary>[] {
  const t = useT("customApi.list");
  const locale = useLocale();
  const status = useStatus();
  return useMemo(() => {
    const number = new Intl.NumberFormat(locale);
    return [
      {
        id: "name",
        header: t("columns.name"),
        role: "primary",
        priority: "always",
        cell: (row) => <DataTableName title={row.name} />,
        sortValue: (row) => row.name,
      },
      {
        id: "version",
        header: t("columns.version"),
        align: "end",
        priority: "low",
        cell: (row) =>
          row.status === "draft"
            ? t("noVersion")
            : t("version", { version: row.currentVersion }),
        sortValue: (row) => row.currentVersion,
      },
      {
        id: "connections",
        header: t("columns.connections"),
        align: "end",
        // Stacked rows say it in their phoneDetail.
        omittable: true,
        cell: (row) => number.format(row.connectionCount),
        sortValue: (row) => row.connectionCount,
      },
      {
        id: "updated",
        header: t("columns.updated"),
        minWidth: RELATIVE_TIME_LEAST_WIDTH,
        priority: "low",
        cell: (row) => <RelativeTime value={row.updatedAt} locale={locale} />,
        sortValue: (row) => Date.parse(row.updatedAt),
      },
      {
        id: "status",
        header: t("columns.status"),
        role: "status",
        minWidth: chipLeastWidth([
          t("status.archived"),
          t("status.inUse"),
          t("status.draft"),
        ]),
        cell: (row) => {
          const shown = status(row);
          return shown ? (
            <StatusChip tone={shown.tone}>{shown.label}</StatusChip>
          ) : null;
        },
        sortValue: (row) => status(row)?.order ?? 1,
      },
    ];
  }, [t, locale, status]);
}

/** The header's two actions; the same in the loading page. */
function ListHeader({
  workspaceId,
  createReason,
  onImport,
}: {
  workspaceId: string;
  createReason: string | null;
  /** Null while loading: the actions show as skeleton shapes. */
  onImport: (() => void) | null;
}) {
  const t = useT("customApi.list");
  const menu = useT("customApi.menu");
  if (onImport === null)
    // Loading: the actions' shapes in their place, never a dead button.
    return (
      <PageHeader
        title={t("title")}
        description={t("description")}
        primaryAction={
          // Import (below 720 px folded into the 40 px "…" button), then
          // Build, at their loaded sizes, so the header does not move.
          <span className="flex items-center gap-2">
            <Skeleton className="size-10 phone:w-19" />
            <Skeleton className="h-10 w-44" />
          </span>
        }
      />
    );
  return (
    <PageHeader
      title={t("title")}
      description={t("description")}
      primaryAction={
        createReason === null ? (
          <Button icon="build" asChild>
            <Link href={`/workspaces/${workspaceId}/custom-apis/new`}>
              {t("build")}
            </Link>
          </Button>
        ) : (
          <Button
            icon="build"
            disabled
            {...(createReason ? { disabledReason: createReason } : {})}
          >
            {t("build")}
          </Button>
        )
      }
      actions={
        <PageAction
          disabled={createReason !== null}
          {...(createReason
            ? { disabledReason: createReason }
            : { onClick: onImport })}
        >
          {t("import")}
        </PageAction>
      }
      moreLabel={menu("more")}
    />
  );
}

/** The whole page below its frame: header, toolbar, table, import flyout. */
export function CustomApiList({
  workspaceId,
  definitions,
  access,
  createReason,
  projects,
}: CustomApiListProps) {
  const t = useT("customApi.list");
  const locale = useLocale();
  const params = useSearchParams();
  const { shallow } = useUrlState();
  const inUrl = parseQuery(params);
  const urlKey = JSON.stringify(inUrl);
  const [query, setQuery] = useState<Query>(inUrl);
  // The URL as far as this list knows: its own writes are not news.
  const known = useRef(urlKey);
  useEffect(() => {
    if (urlKey === known.current) return;
    known.current = urlKey;
    setQuery(JSON.parse(urlKey) as Query);
  }, [urlKey]);
  const write = useCallback(
    (next: Query) => {
      known.current = JSON.stringify(next);
      shallow({
        q: next.search.trim() ? next.search : null,
        archived: next.archived ? "1" : null,
      });
    },
    [shallow],
  );
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (pending.current !== null) clearTimeout(pending.current);
    },
    [],
  );
  const change = (next: Query) => {
    if (pending.current !== null) clearTimeout(pending.current);
    pending.current = null;
    setQuery(next);
    write(next);
  };
  const typeSearch = (search: string) => {
    const next = { ...query, search };
    setQuery(next);
    if (pending.current !== null) clearTimeout(pending.current);
    pending.current = setTimeout(() => {
      pending.current = null;
      write(next);
    }, 250);
  };

  const [importing, setImporting] = useState(false);
  const importOpener = useRef<HTMLElement | null>(null);
  const openImport = useCallback(() => {
    importOpener.current = document.activeElement as HTMLElement | null;
    setImporting(true);
  }, []);

  const search = useDeferredValue(query.search);
  const shown = useMemo(
    () => filterDefinitions(definitions, { ...query, search }),
    [definitions, query, search],
  );
  const columns = useColumns();
  const { actionsFor, dialog } = useDefinitionActions(workspaceId, access);
  const number = new Intl.NumberFormat(locale);
  const filtered = query.archived || search.trim() !== "";
  const total = definitions.length;
  const hidden = definitions.filter((row) => row.archivedAt !== null).length;

  const empty =
    total === 0 ? (
      <EmptyState
        icon="api"
        title={t("emptyTitle")}
        description={t("emptyDescription")}
        action={
          access.canCreate ? (
            <Button icon="build" asChild>
              <Link href={`/workspaces/${workspaceId}/custom-apis/new`}>
                {t("build")}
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
            onClick={() => change(clearedQuery(definitions))}
          >
            {t("clearFilters")}
          </Button>
        }
      />
    );

  return (
    <>
      <ListHeader
        workspaceId={workspaceId}
        createReason={createReason}
        onImport={openImport}
      />
      {total > 0 ? (
        <Toolbar
          label={t("toolbarLabel")}
          search={{
            value: query.search,
            onValueChange: typeSearch,
            label: t("searchLabel"),
            placeholder: t("searchPlaceholder"),
            clearLabel: t("clearSearch"),
          }}
          filters={
            hidden > 0 || query.archived ? (
              <Switch
                label={t("showArchived")}
                checked={query.archived}
                onCheckedChange={(archived) => change({ ...query, archived })}
              />
            ) : undefined
          }
          count={
            filtered || hidden > 0
              ? t("countOf", {
                  shown: number.format(shown.length),
                  total: number.format(total),
                })
              : t("count", { count: total })
          }
        />
      ) : null}
      <DataTable<CustomApiDefinitionSummary>
        label={t("tableLabel")}
        sortBy={{
          label: t("sortBy.label"),
          ascending: t("sortBy.ascending"),
          descending: t("sortBy.descending"),
        }}
        columns={columns}
        rows={shown}
        rowKey={(row) => row.id}
        locale={locale}
        defaultSort={{ columnId: "name", direction: "asc" }}
        rowLink={(row, content) => (
          <Link href={rowPath(workspaceId, row)} prefetch={false}>
            {content}
          </Link>
        )}
        rowMenu={(row) => (
          <DefinitionMenuItems actions={actionsFor(row, { withOpen: true })} />
        )}
        rowMenuLabel={(row) => t("menuLabel", { name: row.name })}
        phoneDetail={(row) =>
          t("phoneConnections", { count: row.connectionCount })
        }
        empty={empty}
      />
      <ImportDefinition
        workspaceId={workspaceId}
        projects={projects}
        open={importing}
        onClose={() => setImporting(false)}
        returnFocusTo={importOpener}
      />
      {dialog}
    </>
  );
}

/** The list while it loads: its header, the toolbar and skeleton rows. */
export function CustomApiListSkeleton({
  workspaceId,
}: {
  workspaceId: string;
}) {
  const t = useT("customApi.list");
  const columns = useColumns();
  return (
    <>
      <ListHeader
        workspaceId={workspaceId}
        createReason={null}
        onImport={null}
      />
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
      <DataTable<CustomApiDefinitionSummary>
        label={t("tableLabel")}
        columns={columns}
        rows={[]}
        rowKey={(row) => row.id}
        rowMenu={() => null}
        rowMenuLabel={() => ""}
        loading
        loadingRows={5}
        empty={null}
      />
    </>
  );
}
