"use client";

import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@netrics/ui/components/dropdown-menu";
import { Page } from "@netrics/ui/components/page";
import { PageHeader } from "@netrics/ui/components/page-header";
import { Spinner } from "@netrics/ui/components/spinner";
import { LinkTab, LinkTabs } from "@netrics/ui/components/tabs";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { useConfirmation } from "@/components/confirm-dialog";
import { DataRouteNotFound } from "@/components/data-area/route-states";
import { UrlStateProvider } from "@/components/data-area/use-url-state";
import { ProjectAssignment } from "@/components/project-select";
import { StoreUpdateSummary } from "@/components/store-update-summary";
import {
  setDataProject,
  type DataSource,
  type ModelDraft,
  type PreparationDraft,
  type ReferenceTable,
  type DataWorkspace as WorkspaceData,
} from "@/lib/data-api";
import { dataErrorKey } from "@/lib/data-editing";
import { loadDataLists } from "@/lib/data-lists";
import { useLocale, useT } from "@/lib/i18n/client";
import { useLeaveGuard } from "@/lib/leave-guard";
import { useNotify } from "@/lib/notify/notify-provider";
import type { SplitKey } from "@/lib/preferences";
import { activeProjectName, projectScope } from "@/lib/project-scope";
import { dataUpdates, installUpdatePath } from "@/lib/store-updates";

import { useDataDelete } from "./data-delete";
import { DataLists, type RowUpdate } from "./data-lists";
import {
  DATA_SECTIONS,
  editorHref,
  sectionFromQuery,
  type DataSection,
} from "./editor-param";
import { ModelEditor } from "./model-editor";
import { PreparationEditor } from "./preparation-editor";
import { ReferenceEditor } from "./reference-editor";
import { useDataEditor, type OpenRecord } from "./use-data-editor";

/*
 * The Data & measures page (spec "List page", plan Task 24): the three
 * lists behind link tabs (`?section=`), and the editor the URL opens on
 * the same route (`?model=`, `?preparation=`, `?reference=`, each an id
 * or `new`, editor-param.ts). Opening an editor pushes a history entry,
 * so Back returns to the list with its search, sort, page and scroll;
 * a dirty editor asks before an in-app link leaves it (useLeaveGuard).
 *
 * Until the editors are rebuilt (stage 2, Tasks 26–32) each renders as
 * before (legacy markup and data.css) below the page header and tabs.
 * A rebuilt editor replaces the whole of EditorHost with its EditorFrame
 * (`<Page width="full" fill>`), which must then be the only child here,
 * directly in the shell's <main>: this component renders no wrapper.
 */

type ProjectRef = { id: string; name: string; archivedAt: string | null };
const NO_PROJECTS: ProjectRef[] = [];
const NO_NAMES: Record<string, string> = {};

/** The nearest ancestor that scrolls (the shell's <main>), or null. */
function scrollContainer(element: Element | null): Element | null {
  for (let node = element?.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if (overflowY === "auto" || overflowY === "scroll") return node;
  }
  return null;
}

export function DataWorkspace({
  workspaceId,
  initial,
  initialPickerSources,
  projects = NO_PROJECTS,
  activeProjectId = null,
  canDelete = false,
  openRecord = null,
  connectionNames = NO_NAMES,
}: {
  workspaceId: string;
  initial: WorkspaceData;
  /** Sources the editors offer; without it, the listed datasets. */
  initialPickerSources?: DataSource[];
  /** The workspace's projects, archived ones included (#573). */
  projects?: ProjectRef[];
  /** The user's active project: lists follow it; null is "All". */
  activeProjectId?: string | null;
  /** Whether the caller may delete preparations and models (#671). */
  canDelete?: boolean;
  /**
   * The preparation or model the URL opens when the lists leave it out
   * (another project, #573: the Studio links here to publish one).
   */
  openRecord?: OpenRecord | null;
  /** Each connection's name by id, for the tables' Source column. */
  connectionNames?: Record<string, string>;
  /**
   * Each editor's pane split from this browser's cookie (parseSplit), for
   * the editors' EditorFrame (stage 2, Tasks 26–32); read by the server so
   * the first paint has it.
   */
  split?: Record<SplitKey, number>;
}) {
  return (
    <UrlStateProvider>
      <Workspace
        workspaceId={workspaceId}
        initial={initial}
        initialPickerSources={initialPickerSources}
        projects={projects}
        activeProjectId={activeProjectId}
        canDelete={canDelete}
        openRecord={openRecord}
        connectionNames={connectionNames}
      />
    </UrlStateProvider>
  );
}

function Workspace({
  workspaceId,
  initial,
  initialPickerSources,
  projects,
  activeProjectId,
  canDelete,
  openRecord,
  connectionNames,
}: {
  workspaceId: string;
  initial: WorkspaceData;
  initialPickerSources?: DataSource[];
  projects: ProjectRef[];
  activeProjectId: string | null;
  canDelete: boolean;
  openRecord: OpenRecord | null;
  connectionNames: Record<string, string>;
}) {
  const t = useT("data");
  const list = useT("data.list");
  const dashboardsT = useT("dashboardsPage");
  const updateT = useT("storeUpdate");
  const locale = useLocale();
  const router = useRouter();
  const notify = useNotify();
  const params = useSearchParams();
  const section = sectionFromQuery(params);
  const listHref = editorHref(workspaceId, null, section);

  const scope = useMemo(
    () => projectScope(activeProjectId, projects),
    [activeProjectId, projects],
  );
  const projectName = activeProjectName(scope, projects);
  const [data, setData] = useState(initial);
  const [pickerSources, setPickerSources] = useState(
    initialPickerSources ?? initial.sources,
  );
  // A new active project (#641), however it changed (the sidebar, another
  // tab, an archive by someone else): the lists follow the refreshed server
  // data, while an open editor keeps its draft.
  const [listedProject, setListedProject] = useState(activeProjectId);
  if (listedProject !== activeProjectId) {
    setListedProject(activeProjectId);
    setData(initial);
    setPickerSources(initialPickerSources ?? initial.sources);
  }
  const refresh = useCallback(async () => {
    try {
      const { data: next, pickerSources: sources } = await loadDataLists(
        workspaceId,
        scope,
      );
      setData(next);
      setPickerSources(sources);
    } catch (failure) {
      notify({ kind: "error", title: t(`errors.${dataErrorKey(failure)}`) });
    }
  }, [workspaceId, scope, notify, t]);

  // Where the list is scrolled to, for Back from an editor.
  const anchor = useRef<HTMLSpanElement>(null);
  const scrolled = useRef(0);
  useEffect(() => {
    const container = scrollContainer(anchor.current);
    if (!container) return;
    const remember = () => (scrolled.current = container.scrollTop);
    container.addEventListener("scroll", remember, { passive: true });
    return () => container.removeEventListener("scroll", remember);
  }, []);

  const editor = useDataEditor({
    workspaceId,
    data,
    openRecord,
    pickerSources,
    messageOf: (failure) => t(`errors.${dataErrorKey(failure)}`),
    listScroll: () => scrolled.current,
  });
  const session = editor.session;

  // Back on the list from its editor: where it was scrolled to.
  const { returnScroll, clearReturnScroll } = editor;
  useLayoutEffect(() => {
    if (session || returnScroll === null) return;
    const container = scrollContainer(anchor.current);
    if (container) container.scrollTop = returnScroll;
    clearReturnScroll();
  }, [session, returnScroll, clearReturnScroll]);

  // Unsaved changes of the open editor: in-app links ask first, and so
  // does its own Back.
  const [dirty, setDirty] = useState(false);
  const [dirtyKey, setDirtyKey] = useState(session?.key);
  if (dirtyKey !== session?.key) {
    setDirtyKey(session?.key);
    setDirty(false);
  }
  const leaveDialog = useLeaveGuard(dirty, t("unsaved"));
  const confirmation = useConfirmation();

  /** To the list: Back when the editor opened from it, else its URL. */
  const toList = useCallback(() => {
    if (session?.fromList) router.back();
    else router.push(listHref, { scroll: false });
  }, [session?.fromList, router, listHref]);

  async function close() {
    const confirmed =
      !dirty ||
      (await confirmation.ask({
        title: t("unsaved"),
        confirm: t("discard"),
        cancel: t("stay"),
        destructive: true,
      }));
    if (!confirmed) return;
    setDirty(false);
    toList();
    void refresh();
  }

  const deleter = useDataDelete({
    workspaceId,
    onGone: (id) => {
      setData((value) => ({
        ...value,
        preparations: value.preparations.filter((p) => p.id !== id),
        models: value.models.filter((m) => m.id !== id),
      }));
      if (editor.record?.id === id) {
        setDirty(false);
        // Not back to an editor of something deleted.
        router.replace(listHref, { scroll: false });
      }
      void refresh();
    },
  });

  // A store-template update (11E): offered, or waiting on its drafts.
  const updates = dataUpdates(data.storeUpdates ?? initial.storeUpdates ?? []);
  const updateOf = useCallback(
    (id: string): RowUpdate | null => {
      const install = updates.marked.get(id);
      return install
        ? {
            label: updateT("dataBanner", { name: install.name }),
            href: installUpdatePath(workspaceId, install),
          }
        : null;
    },
    [updates.marked, updateT, workspaceId],
  );

  const counts: Record<DataSection, number> = {
    datasets: data.sources.length,
    preparations: data.preparations.length,
    models: data.models.length,
  };
  const number = new Intl.NumberFormat(locale);
  const description = projectName
    ? `${t("subtitle")} · ${dashboardsT("activeProjectMeta", { project: projectName })}`
    : t("subtitle");

  const header = (
    <PageHeader
      title={t("title")}
      description={description}
      primaryAction={
        session ? undefined : <NewMenu workspaceId={workspaceId} />
      }
    />
  );
  const tabs = (
    <LinkTabs label={list("tabsLabel")}>
      {DATA_SECTIONS.map((key) => (
        <LinkTab
          key={key}
          current={key === section}
          count={number.format(counts[key])}
          render={
            <Link href={editorHref(workspaceId, null, key)} scroll={false} />
          }
        >
          {list(`tabs.${key}`)}
        </LinkTab>
      ))}
    </LinkTabs>
  );
  const banners = updates.offered.map((install) => {
    const waiting = install.openUpdate?.drafts.filter(
      (draft) => !draft.published,
    ).length;
    const title = updateT("dataBanner", { name: install.name });
    return (
      <Banner
        key={install.requestId}
        tone="warning"
        role="region"
        aria-label={title}
        title={title}
        action={
          <Button variant="secondary" size="small" asChild>
            <Link href={installUpdatePath(workspaceId, install)}>
              {updateT(install.openUpdate ? "openUpdate" : "review")}
            </Link>
          </Button>
        }
      >
        {install.openUpdate ? (
          waiting ? (
            updateT("dataProgress", { count: waiting })
          ) : null
        ) : install.summary ? (
          <StoreUpdateSummary summary={install.summary} />
        ) : null}
      </Banner>
    );
  });

  const deleteBlocked = canDelete ? null : t("delete.forbidden");

  let body: ReactNode;
  if (!session)
    body = (
      <DataLists
        workspaceId={workspaceId}
        section={section}
        data={data}
        projectName={projectName}
        connectionNames={connectionNames}
        deleteBlocked={deleteBlocked}
        deleting={deleter.deleting}
        onDelete={(kind, id, name) => void deleter.ask(kind, id, name)}
        updateOf={updateOf}
      />
    );
  else if (session.state === "missing")
    body = <DataRouteNotFound backHref={listHref} headingLevel={2} />;
  else if (session.state === "loading")
    body = (
      <div className="flex flex-wrap items-center gap-3 text-sm text-ink-muted">
        <Spinner label={list("referenceLoading")} />
        <span role="status">
          {session.progress.total
            ? t("referenceLoadProgress", session.progress)
            : list("referenceLoading")}
        </span>
        <Button variant="secondary" size="small" asChild>
          <Link href={listHref}>{t("cancel")}</Link>
        </Button>
      </div>
    );
  else if (session.state === "failed")
    body = (
      <Banner
        tone="error"
        role="alert"
        title={list("referenceFailed")}
        action={
          <>
            <Button variant="secondary" size="small" onClick={editor.reload}>
              {t("retry")}
            </Button>
            <Button variant="ghost" size="small" asChild>
              <Link href={listHref}>{list("backToList")}</Link>
            </Button>
          </>
        }
      >
        {session.message}
      </Banner>
    );
  else {
    const { param, initial: record, key } = session;
    const saved = editor.record;
    const name =
      saved &&
      (param.kind === "preparation"
        ? data.preparations.find((p) => p.id === saved.id)?.name
        : param.kind === "model"
          ? data.models.find((m) => m.id === saved.id)?.name
          : undefined);
    body = (
      // The legacy editors' styles (data.css) hang off this class.
      <div className="data-page flex flex-col gap-4">
        {saved && param.kind !== "reference" ? (
          <div className="flex flex-wrap items-end gap-3">
            {projects.length > 0 || saved.projectId ? (
              <ProjectAssignment
                key={saved.key}
                projects={projects}
                value={saved.projectId}
                onSave={async (projectId) => {
                  const moved = await setDataProject(
                    workspaceId,
                    param.kind === "preparation" ? "preparations" : "models",
                    saved.id,
                    projectId,
                  );
                  editor.moved(moved.projectId);
                  // The lists follow the active project: it joins or leaves.
                  void refresh();
                }}
                describeError={(failure) =>
                  t(`errors.${dataErrorKey(failure)}`)
                }
              />
            ) : null}
            <Button
              variant="danger"
              icon="trash"
              loading={deleter.deleting === saved.id}
              disabled={deleteBlocked !== null || deleter.deleting !== null}
              disabledReason={deleteBlocked ?? undefined}
              aria-label={t("delete.actionNamed", {
                name: name ?? (record && "name" in record ? record.name : ""),
              })}
              onClick={() =>
                void deleter.ask(
                  param.kind as "preparation" | "model",
                  saved.id,
                  name ?? (record && "name" in record ? record.name : ""),
                )
              }
            >
              {t("delete.action")}
            </Button>
          </div>
        ) : null}
        {param.kind === "preparation" ? (
          <PreparationEditor
            key={key}
            workspaceId={workspaceId}
            sources={editor.sources}
            projectId={scope.active}
            initial={record as PreparationDraft | null}
            sourceId={param.sourceId}
            onSaved={(draft) => {
              editor.saved(draft.id, draft.projectId);
              setData((value) => ({
                ...value,
                preparations: [
                  ...value.preparations.filter((p) => p.id !== draft.id),
                  draft,
                ],
              }));
              if (draft.publishedVersion) void refresh();
            }}
            onClose={() => void close()}
            onDirty={setDirty}
          />
        ) : param.kind === "model" ? (
          <ModelEditor
            key={key}
            workspaceId={workspaceId}
            sources={editor.sources}
            projectId={scope.active}
            initial={record as ModelDraft | null}
            onSaved={(model) => {
              editor.saved(model.id, model.projectId);
              setData((value) => ({
                ...value,
                models: [
                  ...value.models.filter((m) => m.id !== model.id),
                  model,
                ],
              }));
            }}
            onClose={() => void close()}
            onDirty={setDirty}
          />
        ) : (
          <ReferenceEditor
            key={key}
            workspaceId={workspaceId}
            initial={(record as ReferenceTable | null) ?? undefined}
            onDirty={setDirty}
            onClose={() => void close()}
            onSaved={() => {
              setDirty(false);
              toList();
              void refresh();
            }}
          />
        )}
      </div>
    );
  }

  return (
    <Page width="full">
      {header}
      {banners}
      {deleter.notice}
      {tabs}
      {/* Finds the scroll container; takes no room. */}
      <span ref={anchor} hidden />
      {body}
      {/* Each confirmation keys its dialog by its own question count:
          separate scopes, or two first questions would share a key. */}
      <Fragment key="delete">{deleter.dialog}</Fragment>
      <Fragment key="close">{confirmation.dialog}</Fragment>
      <Fragment key="leave">{leaveDialog}</Fragment>
    </Page>
  );
}

/** The page's primary action: what to create, as a menu of links. */
function NewMenu({ workspaceId }: { workspaceId: string }) {
  const list = useT("data.list");
  const items = [
    { kind: "model", section: "models", icon: "dashboard" },
    { kind: "preparation", section: "preparations", icon: "build" },
    { kind: "reference", section: "datasets", icon: "table" },
  ] as const;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button icon="plus">{list("new")}</Button>}
      />
      <DropdownMenuContent>
        {items.map((item) => (
          <DropdownMenuItem
            key={item.kind}
            icon={item.icon}
            render={
              <Link
                href={editorHref(
                  workspaceId,
                  { kind: item.kind, id: "new" },
                  item.section,
                )}
              />
            }
          >
            {list(`newItems.${item.kind}`)}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
