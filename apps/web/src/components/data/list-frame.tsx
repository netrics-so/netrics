"use client";

import { Button } from "@netrics/ui/components/button";
import {
  DataTable,
  type DataTableColumn,
  type SortState,
} from "@netrics/ui/components/data-table";
import { DropdownMenuItem } from "@netrics/ui/components/dropdown-menu";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { Pagination } from "@netrics/ui/components/pagination";
import type { StatusTone } from "@netrics/ui/components/status-chip";
import { Toolbar } from "@netrics/ui/components/toolbar";
import { sortRows } from "@netrics/ui/lib/sort-rows";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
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

import { useUrlState } from "@/components/page/use-url-state";
import type {
  DataSource,
  ModelDraft,
  PreparationDraft,
  DataWorkspace as WorkspaceData,
} from "@/lib/data-api";
import { useLocale, useT } from "@/lib/i18n/client";

import {
  DATA_PAGE_SIZE,
  listQueryParams,
  parseListQuery,
  searchRows,
  type DataListQuery,
} from "./data-list-query";
import type { DataSection } from "./editor-param";
import { InPageLink } from "./in-page-link";

/*
 * What the three lists of Data & measures share (spec "List page"): a
 * search Toolbar over a DataTable whose rows open their preview or editor
 * on this page (editor-param.ts, in-page-link.tsx). The lists are whole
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
export function useStatus() {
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
export function recordDescription(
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
export function useKindLabel(projectName: string | null) {
  const t = useT("data");
  return useCallback(
    (source: DataSource) =>
      t(source.kind === "source" ? "raw" : source.kind) +
      (source.kind === "manual" && projectName ? ` · ${t("allProjects")}` : ""),
    [t, projectName],
  );
}

/** The frame every list shares: toolbar, table, empty states, pages. */
export function ListFrame<Row extends { id: string; name: string }>({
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
        sortByLabels={{
          label: t("sortBy.label"),
          ascending: t("sortBy.ascending"),
          descending: t("sortBy.descending"),
        }}
        columns={columns}
        rows={visible}
        rowKey={(row) => row.id}
        locale={locale}
        sort={sort}
        onSortChange={(next: SortState) =>
          change({ ...query, sort: next, page: 1 })
        }
        rowLink={(row, content) => (
          <InPageLink href={rowHref(row)} rowId={row.id}>
            {content}
          </InPageLink>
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
export function DeleteItem({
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
export function RecordItems({
  open,
  history,
  rowId,
  update,
}: {
  open: string;
  /** The same with its version history open. */
  history: string;
  rowId: string;
  update: RowUpdate | null;
}) {
  const t = useT("data.list");
  return (
    <>
      <DropdownMenuItem
        icon="pencil"
        render={<InPageLink href={open} rowId={rowId} />}
      >
        {t("menu.open")}
      </DropdownMenuItem>
      <DropdownMenuItem
        icon="refresh"
        render={<InPageLink href={history} rowId={rowId} />}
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
