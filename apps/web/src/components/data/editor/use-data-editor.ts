"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  getDataSources,
  getModel,
  getPreparation,
  readReference,
  type DataSource,
  type ModelDraft,
  type PreparationDraft,
  type ReferenceTable,
  type DataWorkspace as WorkspaceData,
} from "@/lib/data-api";
import { newDataId } from "@/lib/data-editing";
import { releaseHistoryGuard } from "@/lib/leave-guard";
import {
  editorSources,
  missingSources,
  referencedSourceIds,
} from "@/lib/project-pickers";

import {
  editorFromQuery,
  editorIdentity,
  isUuid,
  type EditorParam,
} from "../editor-param";

/*
 * What the URL opens on the Data & measures page (`?model=`,
 * `?preparation=`, `?reference=`, `?table=`; editor-param.ts) and what it
 * needs:
 *
 * - its record: from the lists, or from the server page when the lists
 *   leave it out (another project, #573); a reference table's rows are
 *   read in the browser, page by page, with progress; a table's preview
 *   is the listed table;
 * - "missing" when the URL names nothing there (deleted, mistyped,
 *   another workspace's); "failed" when reading it failed (Try again);
 * - the saved item's id and project, for the project select (#573);
 * - the sources its pickers offer: the active project's, plus any the
 *   open item reads from elsewhere;
 * - the row it was opened from, so closing gives that row the focus back
 *   and the list its scroll.
 *
 * Each URL is one session with a key for the editor's state: the key
 * stays while the lists change under it (a project switch, a refresh)
 * and when a new item's first save turns `?model=new` into its id.
 */

/** A preparation or model the server page read for the URL, or its failure. */
export type OpenRecord =
  | { kind: "model"; record: ModelDraft }
  | { kind: "preparation"; record: PreparationDraft }
  | { kind: "model" | "preparation"; id: string; failed: true };

/** The saved item an editor shows, for its project select (#573). */
export type EditorRecord = {
  key: string;
  id: string;
  projectId: string | null;
};

/** The row an item was opened from, and where the list stood. */
export type Opener = {
  /** The opening row's id, and the rows after and before it then. */
  rowId: string | null;
  next: string | null;
  previous: string | null;
  scroll: number;
};

export type EditorSession = {
  key: string;
  identity: string;
  param: NonNullable<EditorParam>;
  /**
   * Opened in this page (from its list or another item): the entry
   * before it is this page's, so closing goes Back to it.
   */
  fromList: boolean;
  opener: Opener | null;
} & (
  | {
      state: "ready";
      initial:
        PreparationDraft | ModelDraft | ReferenceTable | DataSource | null;
    }
  | { state: "missing" }
  | { state: "loading"; progress: { loaded: number; total: number } }
  | { state: "failed"; message: string }
);

/** How a session begins: its record when the page has it. */
function begin(
  param: NonNullable<EditorParam>,
  identity: string,
  data: WorkspaceData,
  open: OpenRecord | null,
  opener: Opener | null,
  failedMessage: string,
  fromList: boolean,
): EditorSession {
  const base = { key: newDataId(), identity, param, fromList, opener };
  if (param.kind === "table") {
    const table = data.sources.find((source) => source.id === param.id);
    return table
      ? { ...base, state: "ready", initial: table }
      : { ...base, state: "missing" };
  }
  if (param.id === "new") return { ...base, state: "ready", initial: null };
  if (param.kind === "reference")
    return data.sources.some(
      (source) => source.id === param.id && source.kind === "manual",
    )
      ? { ...base, state: "loading", progress: { loaded: 0, total: 0 } }
      : { ...base, state: "missing" };
  const listed =
    param.kind === "model"
      ? data.models.find((model) => model.id === param.id)
      : data.preparations.find((item) => item.id === param.id);
  if (listed) return { ...base, state: "ready", initial: listed };
  if (open && open.kind === param.kind) {
    if ("record" in open) {
      if (open.record.id === param.id)
        return { ...base, state: "ready", initial: open.record };
    } else if (open.id === param.id)
      return { ...base, state: "failed", message: failedMessage };
  }
  return { ...base, state: "missing" };
}

export function useDataEditor({
  workspaceId,
  data,
  openRecord,
  pickerSources,
  messageOf,
  readOpener,
  dropOpener,
  writeUrl,
  openedHere,
}: {
  workspaceId: string;
  data: WorkspaceData;
  openRecord: OpenRecord | null;
  pickerSources: DataSource[];
  /** A failure in the catalog's words. */
  messageOf: (failure: unknown) => string;
  /**
   * The row the list just opened the URL's item from, or null: read when
   * a session starts while the list was shown. It is read during render,
   * and React may render more than once before it commits (a render it
   * set aside, StrictMode), so reading must not use it up (#1141).
   */
  readOpener: () => Opener | null;
  /** Forgets that row: called once a session has started. */
  dropOpener: () => void;
  /** Changes the URL in place (no navigation): a new item's own URL. */
  writeUrl: (changes: Record<string, string | null>) => void;
  /** The current history entry was pushed by this page for its item. */
  openedHere: () => boolean;
}) {
  const params = useSearchParams();
  const param = editorFromQuery(params);
  const identity = editorIdentity(param);
  const failedMessage = messageOf(null);

  // A new item's first save: its own URL continues the same session.
  const [alias, setAlias] = useState<string | null>(null);
  const [session, setSession] = useState<EditorSession | null>(() =>
    param && identity
      ? begin(
          param,
          identity,
          data,
          openRecord,
          null,
          failedMessage,
          openedHere(),
        )
      : null,
  );
  // The session that just ended, for the list to restore its focus and
  // scroll from (once).
  const [ended, setEnded] = useState<EditorSession | null>(null);
  if ((session?.identity ?? null) !== identity) {
    if (session && identity && alias === identity) {
      setSession({ ...session, identity, param: param! });
      setAlias(null);
    } else {
      if (session && !identity) setEnded(session);
      setSession(
        param && identity
          ? begin(
              param,
              identity,
              data,
              openRecord,
              session === null ? readOpener() : null,
              failedMessage,
              // Only an entry this page pushed has this page below it (an
              // item reached again by Back after a deep link has not).
              openedHere(),
            )
          : null,
      );
    }
  }

  // The row a session was opened from is used up once that session is
  // shown (committed), not when a render read it.
  const drop = useRef(dropOpener);
  drop.current = dropOpener;
  const sessionKey = session?.key ?? null;
  useEffect(() => {
    if (sessionKey !== null) drop.current();
  }, [sessionKey]);

  // The saved item of this session, once saved here.
  const [saved, setSaved] = useState<EditorRecord | null>(null);
  const record: EditorRecord | null =
    session && saved?.key === session.key
      ? saved
      : session?.state === "ready" &&
          session.initial &&
          "projectId" in session.initial
        ? {
            key: session.key,
            id: session.initial.id,
            projectId: session.initial.projectId,
          }
        : null;

  // What is read in the browser: a reference table's rows (page by page),
  // and a preparation or model whose server read failed (Try again).
  const loadingKey = session?.state === "loading" ? session.key : null;
  const loadingParam = session?.param ?? null;
  const [retry, setRetry] = useState(0);
  const latestMessage = useRef(messageOf);
  latestMessage.current = messageOf;
  useEffect(() => {
    if (!loadingKey || !loadingParam) return;
    const controller = new AbortController();
    const update = (next: Partial<EditorSession>) =>
      setSession((current) =>
        current?.key === loadingKey
          ? ({ ...current, ...next } as EditorSession)
          : current,
      );
    const id = loadingParam.id;
    const read: Promise<EditorSession | Partial<EditorSession>> =
      loadingParam.kind === "reference"
        ? readReference(
            workspaceId,
            id,
            (loaded, total) =>
              update({ state: "loading", progress: { loaded, total } }),
            controller.signal,
          ).then((initial) => ({ state: "ready", initial }))
        : (loadingParam.kind === "model"
            ? getModel(workspaceId, id)
            : getPreparation(workspaceId, id)
          ).then((initial) =>
            initial ? { state: "ready", initial } : { state: "missing" },
          );
    read.then(
      (next) => {
        if (!controller.signal.aborted) update(next);
      },
      (failure: unknown) => {
        if (!controller.signal.aborted)
          update({
            state: "failed",
            message: latestMessage.current(failure),
          });
      },
    );
    return () => controller.abort();
  }, [loadingKey, loadingParam, workspaceId, retry]);

  /** Reads the item again after a failure. */
  const reload = () => {
    setSession((current) =>
      current?.state === "failed" &&
      (current.param.kind === "reference" || isUuid(current.param.id))
        ? {
            ...current,
            state: "loading",
            progress: { loaded: 0, total: 0 },
          }
        : current,
    );
    setRetry((value) => value + 1);
  };

  // Sources the open item reads that the picker scope leaves out (another
  // or an archived project): kept so the editor still knows them.
  const [allSources, setAllSources] = useState<DataSource[] | null>(null);
  const initial = session?.state === "ready" ? session.initial : null;
  const referenced = useMemo(
    () =>
      referencedSourceIds(
        // A reference table or a table's preview reads nothing.
        initial === null || "datasetId" in initial || "kind" in initial
          ? null
          : "graph" in initial
            ? initial.graph
            : initial.definition,
      ),
    [initial],
  );
  const needsAll = missingSources(pickerSources, referenced);
  useEffect(() => {
    if (!needsAll || allSources) return;
    let alive = true;
    getDataSources(workspaceId)
      .then((sources) => {
        if (alive) setAllSources(sources);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [needsAll, allSources, workspaceId]);
  const sources = useMemo(
    () => editorSources(pickerSources, allSources, referenced),
    [pickerSources, allSources, referenced],
  );

  return {
    session,
    record,
    sources,
    reload,
    /** The session that ended last, until the list took its focus back. */
    ended,
    clearEnded: () => setEnded(null),
    /** The open item was saved: its id and project (and a new one's URL). */
    saved(id: string, projectId: string | null) {
      if (!session) return;
      setSaved({ key: session.key, id, projectId });
      // A new preparation or model has its own URL from its first save
      // on, in place, so a reload opens it again. Off the leave guard's
      // history entry first: it is about to be taken back.
      if (session.param.id === "new" && session.param.kind !== "reference") {
        const kind = session.param.kind;
        setAlias(editorIdentity({ kind, id } as EditorParam));
        void releaseHistoryGuard().then(() =>
          writeUrl({ [kind]: id, source: null }),
        );
      }
    },
    /**
     * The open item as the server has it now replaces the one the editor
     * opened with (a save conflict's "Load theirs", #1207): the editor
     * starts again on it, clean, in the same URL.
     */
    reopen(initial: ReferenceTable) {
      setSession((current) =>
        current && current.state === "ready"
          ? { ...current, key: newDataId(), initial }
          : current,
      );
    },
    /** The open item moved to another project. */
    moved(projectId: string | null) {
      if (record) setSaved({ ...record, projectId });
    },
  };
}
