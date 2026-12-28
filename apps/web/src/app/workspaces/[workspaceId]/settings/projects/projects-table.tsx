"use client";

import type { Project } from "@netrics/contracts";
import type { WorkspaceRole } from "@netrics/domain";
import { Button } from "@netrics/ui/components/button";
import {
  DataTable,
  DataTableName,
  type DataTableActionColumn,
  type DataTableColumn,
  type DataTableHandle,
} from "@netrics/ui/components/data-table";
import { DropdownMenuItem } from "@netrics/ui/components/dropdown-menu";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { PageHeader } from "@netrics/ui/components/page-header";
import { Spinner } from "@netrics/ui/components/spinner";
import { StatTile, StatTileGroup } from "@netrics/ui/components/stat-tile";
import { StatusChip } from "@netrics/ui/components/status-chip";
import { useSearchParams } from "next/navigation";
import {
  useId,
  useMemo,
  useRef,
  type ReactElement,
  type ReactNode,
} from "react";

import {
  RELATIVE_TIME_LEAST_WIDTH,
  RelativeTime,
} from "@/components/page/relative-time";
import { useHeaderLine } from "@/components/page/header-line";
import { ShallowLink } from "@/components/page/shallow-link";
import {
  useCloseWhenGone,
  useFlyoutParam,
} from "@/components/page/use-flyout-param";
import { useListQuery } from "@/components/page/use-list-query";
import { projectsHref } from "@/lib/admin-links";
import { useLocale, useT } from "@/lib/i18n/client";
import { projectContents, type ProjectContents } from "@/lib/projects";

import { ProjectFlyout } from "./project-flyout";
import {
  parseProjectsQuery,
  projectsQueryParams,
  type ProjectsShow,
} from "./projects-query";
import { PROJECTS_TABLE, useProjectActions } from "./use-project-actions";

/*
 * The Projects page's client part (spec "Projects"): the header with
 * "New project", the filter tiles (Active; Archived while one exists),
 * the projects table with its row menus and, under Archived, the visible
 * Unarchive, the quiet hint under it, the project flyout and the archive
 * question. The server page loads the projects, the dashboards' and
 * sources' project ids (null: the list could not be read) and what the
 * role may do; the list is whole, so tiles and sort run here.
 *
 * URL state: the tile (`?show=archived`, useListQuery: in place), the
 * flyout (`?project=new|<id>`, useFlyoutParam: a pushed entry). An id
 * that is no project, or a value the role may not open, opens nothing and
 * is told once. A viewer sees the table without menus and plain rows.
 */

/** What the role may do (projects:create, projects:rename). */
export type ProjectPermissions = { create: boolean; rename: boolean };

/** A project as a row shows it. */
type ProjectRow = {
  project: Project;
  contents: ProjectContents;
  /** The member's active project (the "Shown now" chip). */
  shownNow: boolean;
};

function useColumns(): DataTableColumn<ProjectRow>[] {
  const t = useT("projectsPage");
  const locale = useLocale();
  return useMemo(
    () => [
      {
        id: "project",
        label: t("columns.project"),
        role: "primary",
        cell: ({ project, shownNow }) => (
          <DataTableName
            title={project.name}
            {...(shownNow
              ? {
                  badges: (
                    <StatusChip tone="neutral">{t("shownNow")}</StatusChip>
                  ),
                }
              : {})}
          />
        ),
        sortValue: ({ project }) => project.name,
      },
      {
        id: "contents",
        label: t("columns.contents"),
        cell: ({ contents }) =>
          contents === null ? (
            // Seen as "–", heard as "Not available".
            <>
              <span aria-hidden="true">{t("contentsUnknown")}</span>
              <span className="sr-only">{t("contentsUnknownLabel")}</span>
            </>
          ) : (
            t("contents", contents)
          ),
      },
      {
        id: "created",
        label: t("columns.created"),
        priority: "low",
        omittable: true,
        minWidth: RELATIVE_TIME_LEAST_WIDTH,
        cell: ({ project }) => (
          <RelativeTime value={project.createdAt} locale={locale} />
        ),
        sortValue: ({ project }) => project.createdAt,
      },
    ],
    [t, locale],
  );
}

/** "New project": the flyout's link, or disabled with why. */
function NewProject({
  href,
  may,
}: {
  /** The flyout's URL (the page's others kept). */
  href: string;
  may: boolean;
}) {
  const t = useT("projectsPage");
  if (!may)
    return (
      <Button icon="plus" disabled disabledReason={t("createReason")}>
        {t("newProject")}
      </Button>
    );
  return (
    <Button icon="plus" asChild>
      <ShallowLink href={href}>{t("newProject")}</ShallowLink>
    </Button>
  );
}

export function ProjectsList({
  workspaceId,
  projects,
  dashboards,
  connections,
  activeProjectId,
  role,
  can,
}: {
  workspaceId: string;
  projects: readonly Project[];
  /** The dashboards' projects; null when the list could not be read. */
  dashboards: readonly { projectId: string | null }[] | null;
  /** The sources' projects; null when the list could not be read. */
  connections: readonly { projectId: string | null }[] | null;
  /** The member's active project (null: All projects). */
  activeProjectId: string | null;
  /** The reader's role (the header line names it). */
  role: WorkspaceRole;
  can: ProjectPermissions;
}) {
  const t = useT("projectsPage");
  const team = useT("workspace.team");
  const locale = useLocale();
  const tileId = useId();
  const tileIds = {
    active: `${tileId}active`,
    archived: `${tileId}archived`,
  };
  const { query, change } = useListQuery(
    (params) => ({
      show: parseProjectsQuery({ show: params.get("show") ?? undefined }).show,
    }),
    projectsQueryParams,
  );
  const active = useMemo(
    () => projects.filter((project) => project.archivedAt === null),
    [projects],
  );
  const archived = useMemo(
    () => projects.filter((project) => project.archivedAt !== null),
    [projects],
  );
  const headerLine = useHeaderLine(
    t("description", { active: active.length, archived: archived.length }),
    role,
  );
  // Archived only while one exists; else the default.
  const show: ProjectsShow =
    query.show === "archived" && archived.length > 0 ? "archived" : "active";

  const raw = useSearchParams().get("project");
  const ids = useMemo(
    () => new Set(projects.map((project) => project.id)),
    [projects],
  );
  const flyout = useFlyoutParam("project", {
    valid: (value) =>
      value === "new" ? can.create : can.rename && ids.has(value),
    invalidNotice:
      raw === "new"
        ? t("createReason")
        : raw !== null && ids.has(raw)
          ? t("cannotRename")
          : t("projectGone"),
  });
  const open =
    flyout.value === null
      ? null
      : flyout.value === "new"
        ? ("new" as const)
        : (projects.find((project) => project.id === flyout.value) ?? null);
  // A project gone from the list read again while its flyout was open:
  // its parameter goes too.
  const closeOnce = useCloseWhenGone(flyout, open);
  const table = useRef<DataTableHandle>(null);

  const actions = useProjectActions({
    table,
    workspaceId,
    projects,
    activeProjectId,
    tileIds,
  });
  const contents = useMemo(
    () =>
      projectContents(
        projects.map((project) => project.id),
        dashboards,
        connections,
      ),
    [projects, dashboards, connections],
  );
  const rows = useMemo(
    () =>
      (show === "archived" ? archived : active).map((project) => ({
        project,
        contents: contents.get(project.id) ?? null,
        shownNow:
          project.archivedAt === null && project.id === actions.activeId,
      })),
    [show, archived, active, contents, actions.activeId],
  );
  const columns = useColumns();
  const allColumns: (
    DataTableColumn<ProjectRow> | DataTableActionColumn<ProjectRow>
  )[] =
    show === "archived" && can.rename
      ? [
          ...columns,
          {
            kind: "action",
            id: "unarchive",
            label: t("columns.action"),
            rowAction: ({ project }) => ({
              label: t("unarchive"),
              onClick: () => void actions.unarchive(project),
            }),
          },
        ]
      : columns;
  const number = new Intl.NumberFormat(locale);
  const href = (project: string) =>
    projectsHref(workspaceId, {
      ...(show === "archived" ? { show: "archived" as const } : {}),
      project,
    });
  const newProject = <NewProject href={href("new")} may={can.create} />;

  // A viewer's rows are plain: no link, no menu.
  const rowProps:
    | {
        rowLink: (row: ProjectRow, content: ReactNode) => ReactElement;
        rowMenu: (row: ProjectRow) => ReactNode;
        rowMenuLabel: (row: ProjectRow) => string;
      }
    | Record<string, never> = can.rename
    ? {
        rowLink: (row, content) => (
          <ShallowLink href={href(row.project.id)}>{content}</ShallowLink>
        ),
        // An archived row's one action, Unarchive, is visible in the
        // row; its name opens Rename. No menu of one item.
        rowMenu: ({ project, shownNow }) =>
          project.archivedAt !== null ? null : (
            <>
              <DropdownMenuItem
                icon="pencil"
                onClick={() => flyout.open(project.id)}
              >
                {t("rename")}
              </DropdownMenuItem>
              {project.archivedAt === null && !shownNow ? (
                <DropdownMenuItem
                  icon="show"
                  onClick={() => void actions.showOnly(project)}
                >
                  {t("showOnly")}
                </DropdownMenuItem>
              ) : null}
              {project.archivedAt === null ? (
                <DropdownMenuItem
                  icon="hide"
                  onClick={() =>
                    void actions.archive(
                      project,
                      contents.get(project.id) ?? null,
                      shownNow,
                    )
                  }
                >
                  {t("archive")}
                </DropdownMenuItem>
              ) : null}
            </>
          ),
        rowMenuLabel: ({ project }) => t("menuLabel", { name: project.name }),
      }
    : {};

  return (
    <>
      <PageHeader
        title={t("title")}
        description={headerLine}
        primaryAction={newProject}
      />
      {projects.length === 0 ? (
        <EmptyState
          icon="folder"
          title={t("emptyTitle")}
          description={t("emptyDescription")}
          {...(can.create ? { action: newProject } : {})}
        />
      ) : (
        <>
          <StatTileGroup label={t("tilesLabel")}>
            {(["active", "archived"] as const)
              .filter((tile) => tile === "active" || archived.length > 0)
              .map((tile) => (
                <StatTile
                  key={tile}
                  id={tileIds[tile]}
                  label={t(`tiles.${tile}`)}
                  value={number.format(
                    tile === "active" ? active.length : archived.length,
                  )}
                  description={t(`tileDescriptions.${tile}`)}
                  pressed={show === tile}
                  onPressedChange={(on) => {
                    const next = on ? tile : "active";
                    if (next !== show) change({ show: next });
                  }}
                />
              ))}
          </StatTileGroup>
          <DataTable<ProjectRow>
            label={t("tableLabel")}
            data-testid={PROJECTS_TABLE}
            ref={table}
            columns={allColumns}
            rows={rows}
            rowKey={(row) => row.project.id}
            locale={locale}
            // "Created" can still be sorted once its column gives way.
            sortByLabels={{
              label: team("sortBy.label"),
              ascending: team("sortBy.ascending"),
              descending: team("sortBy.descending"),
            }}
            {...rowProps}
            empty={
              <EmptyState
                icon="folder"
                title={t("noneActiveTitle")}
                description={t("noneActiveDescription")}
              />
            }
          />
          <p className="m-0 text-[13px] text-ink-muted">{t("hint")}</p>
        </>
      )}
      <ProjectFlyout
        workspaceId={workspaceId}
        target={open}
        onOpenChange={(next) => {
          if (!next) closeOnce();
        }}
      />
      {actions.dialog}
    </>
  );
}

/**
 * The Projects page while it loads: the header (New project in its place,
 * so nothing moves when the page arrives), the Active tile and the
 * table's skeleton rows, shaped like the table (the menu column too).
 */
export function ProjectsListSkeleton() {
  const t = useT("projectsPage");
  const columns = useColumns();
  return (
    <>
      <PageHeader
        title={t("title")}
        primaryAction={
          <Button icon="plus" disabled>
            {t("newProject")}
          </Button>
        }
      />
      <StatTileGroup
        label={t("tilesLabel")}
        phoneLayout="compact"
        aria-busy="true"
      >
        <StatTile
          label={t("tiles.active")}
          value="–"
          description={t("tileDescriptions.active")}
        />
      </StatTileGroup>
      <DataTable<ProjectRow>
        label={t("tableLabel")}
        columns={columns}
        rows={[]}
        rowKey={(row) => row.project.id}
        rowMenu={() => null}
        rowMenuLabel={() => ""}
        loading
        loadingRows={3}
        empty={<Spinner label={t("loading")} />}
      />
    </>
  );
}
