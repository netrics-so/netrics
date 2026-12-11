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
import { PageAction, PageHeader } from "@netrics/ui/components/page-header";
import { Spinner } from "@netrics/ui/components/spinner";
import { LinkTab, LinkTabs } from "@netrics/ui/components/tabs";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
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
import {
  UrlStateProvider,
  useUrlState,
} from "@/components/data-area/use-url-state";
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
import {
  leaveQuestion,
  releaseHistoryGuard,
  useLeaveGuard,
} from "@/lib/leave-guard";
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
import { DatasetOriginsContext } from "./fields/dataset-select";
import { PreparationEditor } from "./preparation/preparation-editor";
import { ReferenceEditor } from "./reference-editor";
import {
  DataNavContext,
  InPageLink,
  OPENED_HERE,
  openedHere,
  type DataNav,
} from "./in-page-link";
import { useKindLabel } from "./list-frame";
import { useMoveToProject } from "./move-to-project";
import { TablePreview } from "./table-preview";
import { useDataEditor, type OpenRecord, type Opener } from "./use-data-editor";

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
/** Whether the focus was last in the page's tabs (kept across a remount). */
let focusOnTabs = false;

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
  split,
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
  // For the editors' dataset pickers: where each dataset comes from.
  const origins = useMemo(
    () => ({
      connections: connectionNames,
      preparations: Object.fromEntries(
        [
          ...initial.preparations,
          ...(openRecord?.kind === "preparation" && "record" in openRecord
            ? [openRecord.record]
            : []),
        ].map((item) => [item.id, item.name]),
      ),
    }),
    [connectionNames, initial.preparations, openRecord],
  );
  return (
    <UrlStateProvider>
      <DatasetOriginsContext.Provider value={origins}>
        <Workspace
          workspaceId={workspaceId}
          initial={initial}
          initialPickerSources={initialPickerSources}
          projects={projects}
          activeProjectId={activeProjectId}
          canDelete={canDelete}
          openRecord={openRecord}
          connectionNames={connectionNames}
          split={split}
        />
      </DatasetOriginsContext.Provider>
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
  split,
}: {
  workspaceId: string;
  initial: WorkspaceData;
  initialPickerSources?: DataSource[];
  projects: ProjectRef[];
  activeProjectId: string | null;
  canDelete: boolean;
  openRecord: OpenRecord | null;
  connectionNames: Record<string, string>;
  split?: Record<SplitKey, number>;
}) {
  const t = useT("data");
  const common = useT("common");
  const list = useT("data.list");
  const dashboardsT = useT("dashboardsPage");
  const updateT = useT("storeUpdate");
  const locale = useLocale();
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
  // The server's lists whenever it sends new ones (a refresh, a new
  // active project #641, however it changed): the lists follow, while an
  // open editor keeps its draft. Changes inside the page (a tab, an
  // editor) ask the server nothing, so they keep the lists shown.
  const [seen, setSeen] = useState(initial);
  if (seen !== initial) {
    setSeen(initial);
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

  // In-page navigation (in-page-link.tsx): the row an item opens from is
  // remembered with its neighbours and the list's scroll, for its return.
  const opener = useRef<Opener | null>(null);
  const nav = useMemo<DataNav>(
    () => ({
      open(href, rowId = null) {
        opener.current = {
          ...neighbours(anchor.current, rowId),
          scroll: scrolled.current,
        };
        window.history.pushState({ [OPENED_HERE]: true }, "", href);
      },
      show(href) {
        window.history.replaceState(null, "", href);
      },
    }),
    [],
  );
  const { shallow } = useUrlState();

  const editor = useDataEditor({
    workspaceId,
    data,
    openRecord,
    pickerSources,
    messageOf: (failure) => t(`errors.${dataErrorKey(failure)}`),
    readOpener: () =>
      opener.current ?? {
        rowId: null,
        next: null,
        previous: null,
        scroll: scrolled.current,
      },
    dropOpener: () => {
      opener.current = null;
    },
    writeUrl: shallow,
    openedHere,
  });
  const session = editor.session;

  // Where the focus goes once the list shows again: the row an item was
  // opened from (or, deleted, the next row, else the previous one), else
  // the page's New action; never the document's body.
  const [focusTo, setFocusTo] = useState<(string | null)[] | null>(null);
  const { ended, clearEnded } = editor;
  const [deletedId, setDeletedId] = useState<string | null>(null);
  // A tab closed the item: the focus stays on that tab.
  const closedByTab = useRef(false);
  useLayoutEffect(() => {
    if (session || !ended) return;
    if (closedByTab.current) {
      closedByTab.current = false;
      setDeletedId(null);
      clearEnded();
      return;
    }
    const container = scrollContainer(anchor.current);
    if (container && ended.opener) container.scrollTop = ended.opener.scroll;
    const own = ended.opener?.rowId ?? ended.param.id;
    setFocusTo(
      own === deletedId
        ? [ended.opener?.next ?? null, ended.opener?.previous ?? null]
        : [own],
    );
    setDeletedId(null);
    clearEnded();
  }, [session, ended, clearEnded, deletedId]);
  useLayoutEffect(() => {
    if (session || !focusTo) return;
    setFocusTo(null);
    focusRowOrNew(anchor.current, focusTo);
  }, [session, focusTo]);

  // Back or Forward to another tab: a focus on the tabs (or nowhere)
  // follows to the tab now current.
  // Only a change of list moves the focus (never the first render: the
  // user may already be tabbing through the page).
  const shownSection = useRef(section);
  useEffect(() => {
    const track = (event: FocusEvent) => {
      focusOnTabs = !!(event.target as Element | null)?.closest?.(
        "[data-data-tabs]",
      );
    };
    document.addEventListener("focusin", track);
    return () => document.removeEventListener("focusin", track);
  }, []);
  useEffect(() => {
    if (shownSection.current === section) return;
    shownSection.current = section;
    // After the router's own work on the history change: now, and once
    // more after it settled.
    const follow = () => {
      const tabs = anchor.current
        ?.closest('[data-slot="page"]')
        ?.querySelector("[data-data-tabs]");
      const active = document.activeElement;
      const lost = !active || active === document.body;
      if (!tabs || !focusOnTabs || !(lost || tabs.contains(active))) return;
      tabs
        .querySelector<HTMLElement>('a[aria-current="page"]')
        ?.focus({ preventScroll: true });
    };
    const frame = requestAnimationFrame(follow);
    const later = setTimeout(follow, 150);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(later);
    };
  }, [section]);

  // Unsaved changes of the open editor: in-app links ask first, and so
  // does its own Back.
  const [dirty, setDirty] = useState(false);
  const [dirtyKey, setDirtyKey] = useState(session?.key);
  if (dirtyKey !== session?.key) {
    setDirtyKey(session?.key);
    setDirty(false);
  }
  // Browser Back asks too: opening an item pushes an entry, so Back is
  // the natural way to close it.
  const leaveDialog = useLeaveGuard(dirty, t("unsaved"), {
    history: true,
    // Opened as the tab's first page (a deep link): Leave closes the
    // item onto its list, in place of the entry.
    onLeaveInPlace: () => {
      setDirty(false);
      nav.show(listHref);
    },
  });
  const confirmation = useConfirmation();

  /**
   * Closes what is open: Back when it was opened in this page (the list
   * with its search, sort and scroll), else the list in its place, so
   * the history keeps no dead or doubled entry.
   */
  const toList = useCallback(async () => {
    await releaseHistoryGuard();
    if (session?.fromList) window.history.back();
    else nav.show(listHref);
  }, [session?.fromList, nav, listHref]);

  async function close() {
    const confirmed =
      !dirty ||
      // The leave guard's own question (Leave, Stay): the same at the
      // editor's Back as at the browser's.
      (await confirmation.ask(leaveQuestion(t("unsaved"), common)));
    if (!confirmed) return;
    setDirty(false);
    await toList();
    void refresh();
  }

  const listNeighbours = useRef<Omit<Opener, "scroll">>({
    rowId: null,
    next: null,
    previous: null,
  });
  const kindLabel = useKindLabel(projectName);
  const deleter = useDataDelete({
    workspaceId,
    onGone: (id) => {
      setData((value) => ({
        ...value,
        preparations: value.preparations.filter((p) => p.id !== id),
        models: value.models.filter((m) => m.id !== id),
      }));
      setDeletedId(id);
      if (editor.record?.id === id) {
        // Not back to an editor of something deleted.
        setDirty(false);
        void toList();
      } else {
        // Deleted from its row's menu: the focus goes on down the list.
        setFocusTo([
          listNeighbours.current.next,
          listNeighbours.current.previous,
        ]);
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
    <LinkTabs label={list("tabsLabel")} data-data-tabs="">
      {DATA_SECTIONS.map((key) => (
        <LinkTab
          key={key}
          current={key === section}
          count={number.format(counts[key])}
          render={
            <InPageLink
              href={editorHref(workspaceId, null, key)}
              // A tab is a history entry of its own (Back and Forward
              // reach it), written in place: no server, lists kept.
              onFollow={() => {
                closedByTab.current = session !== null;
                shallow(
                  {
                    section: key === "datasets" ? null : key,
                    q: null,
                    sort: null,
                    page: null,
                    model: null,
                    preparation: null,
                    reference: null,
                    table: null,
                    source: null,
                    history: null,
                  },
                  "push",
                );
              }}
            />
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

  // The open item's name as the lists know it (renamed and saved here).
  const savedRecord = editor.record;
  const openKind = session?.state === "ready" ? session.param.kind : null;
  const savedName =
    savedRecord && (openKind === "preparation" || openKind === "model")
      ? ((openKind === "preparation"
          ? data.preparations.find((p) => p.id === savedRecord.id)?.name
          : data.models.find((m) => m.id === savedRecord.id)?.name) ??
        (session?.state === "ready" &&
        session.initial &&
        "name" in session.initial
          ? session.initial.name
          : ""))
      : "";
  const moveTo = useMoveToProject({
    name: savedName,
    projects,
    value: savedRecord?.projectId ?? null,
    onSave: async (projectId) => {
      if (!savedRecord || openKind !== "preparation") return;
      const moved = await setDataProject(
        workspaceId,
        "preparations",
        savedRecord.id,
        projectId,
      );
      editor.moved(moved.projectId);
      // The lists follow the active project: it joins or leaves.
      void refresh();
    },
    describeError: (failure) => t(`errors.${dataErrorKey(failure)}`),
  });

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
        onDelete={(kind, id, name) => {
          listNeighbours.current = neighbours(anchor.current, id);
          void deleter.ask(kind, id, name);
        }}
        updateOf={updateOf}
      />
    );
  else if (session.state === "missing")
    body = (
      // Its way back closes in place of the link's push.
      <div
        className="contents"
        onClickCapture={(event) => {
          const link = (event.target as Element).closest("a");
          // A plain click only: the others open the link as usual.
          if (
            !link ||
            event.button !== 0 ||
            event.metaKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.altKey
          )
            return;
          event.preventDefault();
          void toList();
        }}
      >
        <DataRouteNotFound backHref={listHref} headingLevel={2} />
      </div>
    );
  else if (session.state === "loading")
    body = (
      <div className="flex flex-wrap items-center gap-3 text-sm text-ink-muted">
        <Spinner label={list("referenceLoading")} />
        <span role="status">
          {session.progress.total
            ? t("referenceLoadProgress", session.progress)
            : list("referenceLoading")}
        </span>
        <Button variant="secondary" size="small" onClick={() => void toList()}>
          {t("cancel")}
        </Button>
      </div>
    );
  else if (session.state === "failed")
    body = (
      <Banner
        tone="error"
        role="alert"
        title={list(
          session.param.kind === "reference"
            ? "referenceFailed"
            : "recordFailed",
        )}
        action={
          <>
            <Button variant="secondary" size="small" onClick={editor.reload}>
              {t("retry")}
            </Button>
            <Button variant="ghost" size="small" onClick={() => void toList()}>
              {list("backToList")}
            </Button>
          </>
        }
      >
        {session.message}
      </Banner>
    );
  else if (session.param.kind === "table") {
    const table = session.initial as DataSource;
    body = (
      <TablePreview
        key={session.key}
        workspaceId={workspaceId}
        table={table}
        kindLabel={kindLabel(table)}
        source={
          table.connectionId
            ? (connectionNames[table.connectionId] ?? null)
            : null
        }
        onBack={() => void toList()}
      />
    );
  } else if (session.param.kind === "preparation") {
    // The rebuilt editor is the page (EditorFrame, `<Page fill>`): straight
    // in the shell's <main>, without the list's header and tabs.
    const { param, initial: record, key } = session;
    const saved = editor.record;
    return (
      <DataNavContext.Provider value={nav}>
        <PreparationEditor
          key={key}
          workspaceId={workspaceId}
          backHref={listHref}
          initialSplit={split?.preparation}
          sources={editor.sources}
          projectId={scope.active}
          initial={record as PreparationDraft | null}
          sourceId={param.sourceId}
          notice={deleter.notice}
          menuActions={
            saved ? (
              <>
                {projects.length > 0 || saved.projectId ? (
                  <PageAction icon="folder" onClick={moveTo.open}>
                    {t("moveToProject.action")}
                  </PageAction>
                ) : null}
                <PageAction
                  icon="trash"
                  tone="danger"
                  disabled={deleteBlocked !== null || deleter.deleting !== null}
                  disabledReason={deleteBlocked ?? undefined}
                  onClick={() =>
                    void deleter.ask("preparation", saved.id, savedName)
                  }
                >
                  {t("delete.action")}
                </PageAction>
              </>
            ) : null
          }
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
        {/* Finds the scroll container; takes no room. */}
        <span ref={anchor} hidden />
        <Fragment key="move">{moveTo.dialog}</Fragment>
        <Fragment key="delete">{deleter.dialog}</Fragment>
        <Fragment key="close">{confirmation.dialog}</Fragment>
        <Fragment key="leave">{leaveDialog}</Fragment>
      </DataNavContext.Provider>
    );
  } else {
    const { param, initial: record, key } = session;
    const saved = editor.record;
    const name =
      saved && param.kind === "model"
        ? data.models.find((m) => m.id === saved.id)?.name
        : undefined;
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
                    "models",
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
                  "model",
                  saved.id,
                  name ?? (record && "name" in record ? record.name : ""),
                )
              }
            >
              {t("delete.action")}
            </Button>
          </div>
        ) : null}
        {param.kind === "model" ? (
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
              void toList();
              void refresh();
            }}
          />
        )}
      </div>
    );
  }

  return (
    <DataNavContext.Provider value={nav}>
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
    </DataNavContext.Provider>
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
        render={
          <Button icon="plus" data-new-action="">
            {list("new")}
          </Button>
        }
      />
      <DropdownMenuContent>
        {items.map((item) => (
          <DropdownMenuItem
            key={item.kind}
            icon={item.icon}
            render={
              <InPageLink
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

/** The page's row links in order, without the hidden copies. */
function rowLinks(anchor: Element | null): HTMLElement[] {
  const page = anchor?.closest('[data-slot="page"]') ?? document;
  return [
    ...page.querySelectorAll<HTMLElement>(
      'table a[data-row-id]:not([aria-hidden="true"])',
    ),
  ];
}

/** A row and the rows after and before it, as the list shows them now. */
function neighbours(
  anchor: Element | null,
  rowId: string | null,
): Omit<Opener, "scroll"> {
  const ids = rowLinks(anchor).map((link) => link.dataset.rowId ?? "");
  const at = rowId ? ids.indexOf(rowId) : -1;
  return {
    rowId,
    next: at >= 0 ? (ids[at + 1] ?? null) : null,
    previous: at > 0 ? (ids[at - 1] ?? null) : null,
  };
}

/** Focuses the first of `ids` the list shows, else the New action. */
function focusRowOrNew(anchor: Element | null, ids: (string | null)[]) {
  const links = rowLinks(anchor);
  for (const id of ids) {
    const link = id ? links.find((row) => row.dataset.rowId === id) : null;
    if (link) {
      link.focus({ preventScroll: true });
      return;
    }
  }
  const page = anchor?.closest('[data-slot="page"]') ?? document;
  const fallback = [
    ...page.querySelectorAll<HTMLElement>("[data-new-action]"),
  ].find((button) => !button.closest("[inert]"));
  fallback?.focus({ preventScroll: true });
}
