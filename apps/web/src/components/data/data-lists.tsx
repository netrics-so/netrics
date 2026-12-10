"use client";

import { Actions } from "@netrics/ui/components/actions";
import { Button } from "@netrics/ui/components/button";
import {
  DataTable,
  DataTableName,
  type DataTableColumn,
  type SortState,
} from "@netrics/ui/components/data-table";
import { DropdownMenuItem } from "@netrics/ui/components/dropdown-menu";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { Pagination } from "@netrics/ui/components/pagination";
import { Spinner } from "@netrics/ui/components/spinner";
import {
  StatusChip,
  type StatusTone,
} from "@netrics/ui/components/status-chip";
import { LinkTab, LinkTabs } from "@netrics/ui/components/tabs";
import { Toolbar } from "@netrics/ui/components/toolbar";
import { sortRows } from "@netrics/ui/lib/sort-rows";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";

import { RelativeTime } from "@/components/data-area/relative-time";
import { useUrlState } from "@/components/data-area/use-url-state";
import type {
  DataSource,
  ModelDraft,
  PreparationDraft,
  DataWorkspace as WorkspaceData,
} from "@/lib/data-api";
import { useLocale, useT } from "@/lib/i18n/client";
import { referencedSourceIds } from "@/lib/project-pickers";

import {
  DATA_PAGE_SIZE,
  listQueryParams,
  parseListQuery,
  searchRows,
  type DataListQuery,
} from "./data-list-query";
import { DATA_SECTIONS, editorHref, type DataSection } from "./editor-param";

/*
 * The three lists of Data & measures (spec "List page", plan Task 24):
 * tables (the datasets the editors read), preparations and models, each a
 * search Toolbar over a DataTable whose rows open their editor on this
 * page (`?model=<id>` and so on, editor-param.ts). The lists are whole
 * (the active project's, as the server page loads them), so search, sort
 * and page are URL state written in place, as on the Connected list:
 * typing waits 250 ms (or the field's blur, or the page going away)
 * before it reaches the URL, a change goes back to page 1, and Back from
 * an editor finds them as they were.
 */

/** How long typing must pause before the search goes into the URL. */
const SEARCH_WRITE_MS = 250;

export type DeleteKind = "preparation" | "model";

/** A store-template update that changes a record (11E), for its row. */
export type RowUpdate = { label: string; href: string };

export type DataListsProps = {
  workspaceId: string;
  section: DataSection;
  data: WorkspaceData;
  /** The active project's name; reference tables say they are shared. */
  projectName: string | null;
  /** Each connection's name by id, for the tables' Source column. */
  connectionNames: Record<string, string>;
  /** Null when the caller may delete; else why not. */
  deleteBlocked: string | null;
  /** The record being deleted, if any. */
  deleting: string | null;
  onDelete: (kind: DeleteKind, id: string, name: string) => void;
  /** The template update that changes a record, if any. */
  updateOf: (id: string) => RowUpdate | null;
};

const QUERY_KEY = (query: DataListQuery) => JSON.stringify(query);

/**
 * The list's search, sort and page: read from the URL, kept as state so
 * typing stays immediate, written back in place. A change the list did
 * not write (Back, a link) is adopted.
 */
function useListQuery(section: DataSection) {
  const params = useSearchParams();
  const { shallow } = useUrlState();
  const inUrl = parseListQuery(section, {
    q: params.get("q"),
    sort: params.get("sort"),
    page: params.get("page"),
  });
  const urlKey = QUERY_KEY(inUrl);
  const [query, setQuery] = useState(inUrl);
  const known = useRef(urlKey);
  useEffect(() => {
    if (urlKey === known.current) return;
    known.current = urlKey;
    setQuery(JSON.parse(urlKey) as DataListQuery);
  }, [urlKey]);

  const pendingWrite = useRef<ReturnType<typeof setTimeout> | null>(null);
  const write = useCallback(
    (next: DataListQuery) => {
      if (pendingWrite.current !== null) clearTimeout(pendingWrite.current);
      pendingWrite.current = null;
      known.current = QUERY_KEY(next);
      shallow(listQueryParams(next));
    },
    [shallow],
  );
  const latest = useRef(query);
  latest.current = query;
  const flush = useCallback(() => {
    if (pendingWrite.current !== null) write(latest.current);
  }, [write]);
  useEffect(() => {
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, [flush]);
  // Leaving the list drops a write still waiting: the URL is no longer
  // the list's own then.
  useEffect(
    () => () => {
      if (pendingWrite.current !== null) clearTimeout(pendingWrite.current);
    },
    [],
  );
  const change = (next: DataListQuery) => {
    setQuery(next);
    write(next);
  };
  const typeSearch = (search: string) => {
    const next = { ...latest.current, search, page: 1 };
    setQuery(next);
    if (pendingWrite.current !== null) clearTimeout(pendingWrite.current);
    pendingWrite.current = setTimeout(() => write(next), SEARCH_WRITE_MS);
  };
  return {
    query,
    change,
    typeSearch,
    flush,
  };
}

/** A preparation's or model's state in a word (#697: the server's flag). */
function useStatus() {
  const t = useT("data");
  return useCallback(
    (item: {
      publishedVersion: number | null;
      hasUnpublishedChanges: boolean;
    }): { tone: StatusTone; label: string; order: number } =>
      item.publishedVersion === null
        ? { tone: "neutral", label: t("unpublished"), order: 0 }
        : item.hasUnpublishedChanges
          ? { tone: "warning", label: t("changed"), order: 1 }
          : {
              tone: "ok",
              label: t("published", { version: item.publishedVersion }),
              order: 2,
            },
    [t],
  );
}

/** The line under a record's name: its live version while changed, an update. */
function recordDescription(
  t: ReturnType<typeof useT<"data">>,
  item: PreparationDraft | ModelDraft,
  update: RowUpdate | null,
): string | undefined {
  const parts = [
    item.publishedVersion !== null && item.hasUnpublishedChanges
      ? t("published", { version: item.publishedVersion })
      : null,
    update?.label ?? null,
  ].filter((part): part is string => part !== null);
  return parts.length ? parts.join(" · ") : undefined;
}

/** A table's kind in words, shared when the list is a project's. */
function useKindLabel(projectName: string | null) {
  const t = useT("data");
  return useCallback(
    (source: DataSource) =>
      t(source.kind === "source" ? "raw" : source.kind) +
      (source.kind === "manual" && projectName ? ` · ${t("allProjects")}` : ""),
    [t, projectName],
  );
}

export function DataLists(props: DataListsProps) {
  const { section } = props;
  // A list per section, so each keeps its own query hooks.
  return section === "datasets" ? (
    <DatasetList key="datasets" {...props} />
  ) : section === "preparations" ? (
    <PreparationList key="preparations" {...props} />
  ) : (
    <ModelList key="models" {...props} />
  );
}

/** The frame every list shares: toolbar, table, empty states, pages. */
function ListFrame<Row extends { id: string; name: string }>({
  section,
  rows,
  columns,
  rowHref,
  rowMenu,
  phoneDetail,
  empty,
}: {
  section: DataSection;
  rows: Row[];
  columns: DataTableColumn<Row>[];
  rowHref: (row: Row) => string;
  rowMenu: (row: Row) => ReactNode;
  phoneDetail: (row: Row) => ReactNode;
  /** The first-use empty state. */
  empty: ReactNode;
}) {
  const t = useT("data.list");
  const locale = useLocale();
  const { href } = useUrlState();
  const { query, change, typeSearch, flush } = useListQuery(section);
  const search = useDeferredValue(query.search);
  const shown = useMemo(() => searchRows(rows, search), [rows, search]);
  const sort = query.sort;
  const sorted = useMemo(() => {
    const column = columns.find((c) => c.id === sort.columnId);
    return column?.sortValue
      ? sortRows(shown, column.sortValue, sort.direction, locale)
      : shown;
  }, [columns, shown, sort, locale]);
  const pageCount = Math.max(1, Math.ceil(sorted.length / DATA_PAGE_SIZE));
  const page = Math.min(query.page, pageCount);
  const from = (page - 1) * DATA_PAGE_SIZE;
  const visible = sorted.slice(from, from + DATA_PAGE_SIZE);
  const number = new Intl.NumberFormat(locale);
  const filtered = search.trim() !== "";

  return (
    <>
      {rows.length ? (
        // A search still waiting goes into the URL as soon as the focus
        // leaves the field (to open a row, say).
        <div className="contents" onBlur={flush}>
          <Toolbar
            label={t(`toolbarLabels.${section}`)}
            search={{
              value: query.search,
              onValueChange: typeSearch,
              label: t(`toolbarLabels.${section}`),
              placeholder: t("searchPlaceholder"),
              clearLabel: t("clearSearch"),
            }}
            count={
              filtered
                ? t("countOf", {
                    shown: number.format(shown.length),
                    total: number.format(rows.length),
                  })
                : t(`counts.${section}`, { count: rows.length })
            }
          />
        </div>
      ) : null}
      <DataTable<Row>
        label={t(`tabs.${section}`)}
        columns={columns}
        rows={visible}
        rowKey={(row) => row.id}
        locale={locale}
        sort={sort}
        onSortChange={(next: SortState) =>
          change({ ...query, sort: next, page: 1 })
        }
        rowLink={(row, content) => (
          <Link href={rowHref(row)} prefetch={false}>
            {content}
          </Link>
        )}
        rowMenu={rowMenu}
        rowMenuLabel={(row) => t("menuLabel", { name: row.name })}
        phoneDetail={phoneDetail}
        empty={
          rows.length ? (
            <EmptyState
              icon="search"
              title={t("filteredTitle")}
              description={t("filteredDescription")}
              action={
                <Button
                  variant="secondary"
                  onClick={() => change({ ...query, search: "", page: 1 })}
                >
                  {t("clearSearchAction")}
                </Button>
              }
            />
          ) : (
            empty
          )
        }
        footer={
          pageCount > 1 ? (
            <Pagination
              label={t("pagesLabel")}
              page={page}
              pageCount={pageCount}
              rangeText={t("range", {
                from: number.format(from + 1),
                to: number.format(from + visible.length),
                total: number.format(sorted.length),
              })}
              previousLabel={t("previous")}
              nextLabel={t("next")}
              pageLabel={(n) => t("page", { page: n })}
              link={(n, linkProps) => (
                <PageLink
                  href={href({ page: n === 1 ? null : String(n) })}
                  onFollow={() => change({ ...query, page: n })}
                  {...linkProps}
                />
              )}
            />
          ) : undefined
        }
      />
    </>
  );
}

/** A page of a list: a real link; a plain click changes the page in place. */
function PageLink({
  href,
  onFollow,
  ...props
}: { href: string; onFollow: () => void } & Record<string, unknown>) {
  return (
    <Link
      href={href}
      prefetch={false}
      scroll={false}
      {...props}
      onClick={(event: MouseEvent<HTMLAnchorElement>) => {
        if (
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        event.preventDefault();
        onFollow();
      }}
    />
  );
}

/** Delete in a row's menu: danger, or disabled with the reason. */
function DeleteItem({
  kind,
  item,
  props,
}: {
  kind: DeleteKind;
  item: { id: string; name: string };
  props: DataListsProps;
}) {
  const t = useT("data.list");
  return (
    <DropdownMenuItem
      icon="trash"
      tone="danger"
      disabled={props.deleteBlocked !== null || props.deleting !== null}
      disabledReason={props.deleteBlocked ?? undefined}
      onClick={() => props.onDelete(kind, item.id, item.name)}
    >
      {t("menu.delete")}
    </DropdownMenuItem>
  );
}

/** Open, History and the template update, for a preparation or a model. */
function RecordItems({
  open,
  update,
}: {
  open: string;
  update: RowUpdate | null;
}) {
  const t = useT("data.list");
  return (
    <>
      <DropdownMenuItem icon="pencil" render={<Link href={open} />}>
        {t("menu.open")}
      </DropdownMenuItem>
      <DropdownMenuItem
        icon="refresh"
        render={<Link href={`${open}&history=1`} />}
      >
        {t("menu.history")}
      </DropdownMenuItem>
      {update ? (
        <DropdownMenuItem icon="template" render={<Link href={update.href} />}>
          {t("menu.update")}
        </DropdownMenuItem>
      ) : null}
    </>
  );
}

function DatasetList(props: DataListsProps) {
  const { workspaceId, data, connectionNames, projectName } = props;
  const t = useT("data.list");
  const locale = useLocale();
  const dataT = useT("data");
  const kindLabel = useKindLabel(projectName);
  const number = useMemo(() => new Intl.NumberFormat(locale), [locale]);
  const prepareHref = (row: DataSource) =>
    editorHref(
      workspaceId,
      { kind: "preparation", id: "new", sourceId: row.id },
      "datasets",
    );
  const source = (row: DataSource) =>
    row.connectionId ? (connectionNames[row.connectionId] ?? null) : null;
  const columns = useMemo<DataTableColumn<DataSource>[]>(
    () => [
      {
        id: "name",
        header: t("columns.name"),
        role: "primary",
        priority: "always",
        cell: (row) => (
          <DataTableName title={row.name} description={kindLabel(row)} />
        ),
        sortValue: (row) => row.name,
      },
      {
        id: "source",
        header: t("columns.source"),
        cell: (row) => source(row) ?? "—",
        truncate: (row) => source(row) ?? "—",
      },
      {
        id: "rows",
        header: t("columns.rows"),
        align: "end",
        cell: (row) =>
          row.rowCount === null ? "—" : number.format(row.rowCount),
        sortValue: (row) => row.rowCount,
      },
    ],
    [t, kindLabel, number, connectionNames],
  );
  // Connections often hold tables of the same name ("Signups"): ordered
  // by their source first, so the (stable) sort by name lists them the
  // same in every load.
  const rows = useMemo(() => {
    const collator = new Intl.Collator(locale);
    const sourceOf = (row: DataSource) =>
      row.connectionId ? (connectionNames[row.connectionId] ?? "") : "";
    return [...data.sources].sort(
      (a, b) =>
        collator.compare(sourceOf(a), sourceOf(b)) ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
  }, [data.sources, connectionNames, locale]);
  return (
    <ListFrame<DataSource>
      section="datasets"
      rows={rows}
      columns={columns}
      rowHref={prepareHref}
      rowMenu={(row) => (
        <>
          <DropdownMenuItem
            icon="build"
            render={<Link href={prepareHref(row)} />}
          >
            {t("menu.prepare")}
          </DropdownMenuItem>
          {row.kind === "manual" ? (
            <DropdownMenuItem
              icon="table"
              render={
                <Link
                  href={editorHref(
                    workspaceId,
                    { kind: "reference", id: row.id },
                    "datasets",
                  )}
                />
              }
            >
              {t("menu.editReference")}
            </DropdownMenuItem>
          ) : null}
        </>
      )}
      phoneDetail={(row) =>
        [
          source(row),
          row.rowCount === null
            ? null
            : t("phoneRows", { count: row.rowCount }),
        ]
          .filter(Boolean)
          .join(" · ")
      }
      empty={
        <EmptyState
          icon="database"
          title={dataT("emptyDatasets")}
          description={dataT("emptyDatasetsHint")}
          action={
            <Actions>
              <Button icon="plug" asChild>
                <Link href={`/workspaces/${workspaceId}/connections/new`}>
                  {t("empty.datasetsAction")}
                </Link>
              </Button>
              <Button variant="secondary" icon="table" asChild>
                <Link
                  href={editorHref(
                    workspaceId,
                    { kind: "reference", id: "new" },
                    "datasets",
                  )}
                >
                  {t("empty.referenceAction")}
                </Link>
              </Button>
            </Actions>
          }
        />
      }
    />
  );
}

/** The names of the tables a definition reads, as one line. */
function useSourceNames(data: WorkspaceData) {
  return useCallback(
    (definition: unknown) => {
      const names = new Map(data.sources.map((s) => [s.id, s.name]));
      return [...referencedSourceIds(definition)]
        .map((id) => names.get(id))
        .filter((name): name is string => !!name)
        .join(", ");
    },
    [data.sources],
  );
}

function PreparationList(props: DataListsProps) {
  const { workspaceId, data, updateOf } = props;
  const t = useT("data.list");
  const dataT = useT("data");
  const locale = useLocale();
  const status = useStatus();
  const sourceNames = useSourceNames(data);
  const open = (row: PreparationDraft) =>
    editorHref(
      workspaceId,
      { kind: "preparation", id: row.id },
      "preparations",
    );
  const columns = useMemo<DataTableColumn<PreparationDraft>[]>(
    () => [
      {
        id: "name",
        header: t("columns.name"),
        role: "primary",
        priority: "always",
        cell: (row) => (
          <DataTableName
            title={row.name}
            description={recordDescription(dataT, row, updateOf(row.id))}
          />
        ),
        sortValue: (row) => row.name,
      },
      {
        id: "source",
        header: t("columns.source"),
        cell: (row) => sourceNames(row.graph) || "—",
        truncate: (row) => sourceNames(row.graph) || "—",
      },
      {
        id: "status",
        header: t("columns.status"),
        role: "status",
        cell: (row) => {
          const { tone, label } = status(row);
          return <StatusChip tone={tone}>{label}</StatusChip>;
        },
        sortValue: (row) => status(row).order,
      },
      {
        id: "updated",
        header: t("columns.updated"),
        priority: "low",
        cell: (row) => <RelativeTime value={row.updatedAt} locale={locale} />,
        sortValue: (row) => Date.parse(row.updatedAt),
      },
    ],
    [t, dataT, locale, status, sourceNames, updateOf],
  );
  return (
    <ListFrame<PreparationDraft>
      section="preparations"
      rows={data.preparations}
      columns={columns}
      rowHref={open}
      rowMenu={(row) => (
        <>
          <RecordItems open={open(row)} update={updateOf(row.id)} />
          <DeleteItem kind="preparation" item={row} props={props} />
        </>
      )}
      phoneDetail={(row) => (
        <>
          {sourceNames(row.graph) ? `${sourceNames(row.graph)} · ` : null}
          <RelativeTime value={row.updatedAt} locale={locale} />
        </>
      )}
      empty={
        <EmptyState
          icon="build"
          title={dataT("emptyPreparations")}
          description={dataT("emptyPreparationsHint")}
          action={
            <Button icon="plus" asChild>
              <Link
                href={editorHref(
                  workspaceId,
                  { kind: "preparation", id: "new" },
                  "preparations",
                )}
              >
                {t("empty.preparationsAction")}
              </Link>
            </Button>
          }
        />
      }
    />
  );
}

function ModelList(props: DataListsProps) {
  const { workspaceId, data, updateOf } = props;
  const t = useT("data.list");
  const dataT = useT("data");
  const locale = useLocale();
  const status = useStatus();
  const number = useMemo(() => new Intl.NumberFormat(locale), [locale]);
  const open = (row: ModelDraft) =>
    editorHref(workspaceId, { kind: "model", id: row.id }, "models");
  const columns = useMemo<DataTableColumn<ModelDraft>[]>(
    () => [
      {
        id: "name",
        header: t("columns.name"),
        role: "primary",
        priority: "always",
        cell: (row) => (
          <DataTableName
            title={row.name}
            description={recordDescription(dataT, row, updateOf(row.id))}
          />
        ),
        sortValue: (row) => row.name,
      },
      {
        id: "tables",
        header: t("columns.tables"),
        align: "end",
        priority: "low",
        cell: (row) => number.format(row.definition.datasets.length),
        sortValue: (row) => row.definition.datasets.length,
      },
      {
        id: "measures",
        header: t("columns.measures"),
        align: "end",
        cell: (row) => number.format(row.definition.measures.length),
        sortValue: (row) => row.definition.measures.length,
      },
      {
        id: "status",
        header: t("columns.status"),
        role: "status",
        cell: (row) => {
          const { tone, label } = status(row);
          return <StatusChip tone={tone}>{label}</StatusChip>;
        },
        sortValue: (row) => status(row).order,
      },
      {
        id: "updated",
        header: t("columns.updated"),
        priority: "low",
        cell: (row) => <RelativeTime value={row.updatedAt} locale={locale} />,
        sortValue: (row) => Date.parse(row.updatedAt),
      },
    ],
    [t, dataT, locale, number, status, updateOf],
  );
  return (
    <ListFrame<ModelDraft>
      section="models"
      rows={data.models}
      columns={columns}
      rowHref={open}
      rowMenu={(row) => (
        <>
          <RecordItems open={open(row)} update={updateOf(row.id)} />
          <DeleteItem kind="model" item={row} props={props} />
        </>
      )}
      phoneDetail={(row) => (
        <>
          {`${t("phoneMeasures", { count: row.definition.measures.length })} · `}
          <RelativeTime value={row.updatedAt} locale={locale} />
        </>
      )}
      empty={
        <EmptyState
          icon="dashboard"
          title={dataT("emptyModels")}
          description={dataT("emptyModelsHint")}
          action={
            <Button icon="plus" asChild>
              <Link
                href={editorHref(
                  workspaceId,
                  { kind: "model", id: "new" },
                  "models",
                )}
              >
                {t("empty.modelsAction")}
              </Link>
            </Button>
          }
        />
      }
    />
  );
}

/**
 * The page while it loads, shaped like it so nothing jumps when it
 * arrives: the tabs without figures, the toolbar with a spinner and the
 * table's skeleton rows. The URL is not known here, so no tab is current.
 */
export function DataListsSkeleton() {
  const t = useT("data.list");
  const { workspaceId } = useParams<{ workspaceId: string }>();
  const columns: DataTableColumn<{ id: string }>[] = [
    {
      id: "name",
      header: t("columns.name"),
      role: "primary",
      priority: "always",
      cell: () => null,
    },
    { id: "source", header: t("columns.source"), cell: () => null },
    {
      id: "status",
      header: t("columns.status"),
      role: "status",
      cell: () => null,
    },
    {
      id: "updated",
      header: t("columns.updated"),
      priority: "low",
      cell: () => null,
    },
  ];
  return (
    <>
      <LinkTabs label={t("tabsLabel")} aria-busy="true">
        {DATA_SECTIONS.map((key) => (
          <LinkTab
            key={key}
            count="–"
            render={<Link href={editorHref(workspaceId, null, key)} />}
          >
            {t(`tabs.${key}`)}
          </LinkTab>
        ))}
      </LinkTabs>
      <Toolbar
        label={t("toolbarLabels.datasets")}
        search={{
          value: "",
          onValueChange: () => {},
          label: t("toolbarLabels.datasets"),
          placeholder: t("searchPlaceholder"),
          clearLabel: t("clearSearch"),
        }}
        actions={<Spinner label={t("loading")} />}
      />
      <DataTable<{ id: string }>
        label={t("tabs.datasets")}
        columns={columns}
        rows={[]}
        rowKey={(row) => row.id}
        rowMenu={() => null}
        rowMenuLabel={() => ""}
        loading
        loadingRows={6}
        empty={null}
      />
    </>
  );
}
