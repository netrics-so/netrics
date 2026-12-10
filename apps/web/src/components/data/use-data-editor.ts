"use client";

import { useSearchParams } from "next/navigation";

import { useUrlState } from "@/components/data-area/use-url-state";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  getDataSources,
  readReference,
  type DataSource,
  type ModelDraft,
  type PreparationDraft,
  type ReferenceTable,
  type DataWorkspace as WorkspaceData,
} from "@/lib/data-api";
import { newDataId } from "@/lib/data-editing";
import {
  editorSources,
  missingSources,
  referencedSourceIds,
} from "@/lib/project-pickers";

import {
  editorFromQuery,
  editorIdentity,
  type EditorParam,
} from "./editor-param";

/*
 * The editor the URL opens on the Data & measures page (`?model=`,
 * `?preparation=`, `?reference=`, editor-param.ts) and what it needs:
 *
 * - its record: from the lists, or from the server page when the lists
 *   leave it out (another project, #573); a reference table's rows are
 *   read in the browser, page by page, with progress;
 * - "missing" when the URL names nothing there (deleted, mistyped);
 * - the saved item's id and project, for the project select (#573);
 * - the sources its pickers offer: the active project's, plus any the
 *   open item reads from elsewhere.
 *
 * Each editor URL is one session with a key for the editor's state: the
 * key stays while the lists change under it (a project switch, a refresh)
 * and when a new item's first save turns `?model=new` into its id.
 */

/** A preparation or model the server page loaded for the URL's editor. */
export type OpenRecord =
  | { kind: "model"; record: ModelDraft }
  | { kind: "preparation"; record: PreparationDraft };

/** The saved item an editor shows, for its project select (#573). */
export type EditorRecord = {
  key: string;
  id: string;
  projectId: string | null;
};

export type EditorSession = {
  key: string;
  identity: string;
  param: NonNullable<EditorParam>;
  /** The list was on screen when it opened: Back returns to it. */
  fromList: boolean;
  /** Where the list was scrolled to then. */
  listScroll: number;
} & (
  | {
      state: "ready";
      initial: PreparationDraft | ModelDraft | ReferenceTable | null;
    }
  | { state: "missing" }
  | { state: "loading"; progress: { loaded: number; total: number } }
  | { state: "failed"; message: string }
);

type Start = { fromList: boolean; listScroll: number };

/** How a session begins: its record when the page has it. */
function begin(
  param: NonNullable<EditorParam>,
  identity: string,
  data: WorkspaceData,
  open: OpenRecord | null,
  start: Start,
): EditorSession {
  const base = { key: newDataId(), identity, param, ...start };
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
  const linked =
    open?.kind === param.kind && open.record.id === param.id
      ? open.record
      : undefined;
  const initial = listed ?? linked;
  return initial
    ? { ...base, state: "ready", initial }
    : { ...base, state: "missing" };
}

export function useDataEditor({
  workspaceId,
  data,
  openRecord,
  pickerSources,
  messageOf,
  listScroll,
}: {
  workspaceId: string;
  data: WorkspaceData;
  openRecord: OpenRecord | null;
  pickerSources: DataSource[];
  /** A failure in the catalog's words. */
  messageOf: (failure: unknown) => string;
  /** Where the list is scrolled to now (read when an editor opens). */
  listScroll: () => number;
}) {
  const params = useSearchParams();
  const { shallow } = useUrlState();
  const param = editorFromQuery(params);
  const identity = editorIdentity(param);

  // A new item's first save: its own URL continues the same session.
  const [alias, setAlias] = useState<string | null>(null);
  const [session, setSession] = useState<EditorSession | null>(() =>
    param && identity
      ? begin(param, identity, data, openRecord, {
          fromList: false,
          listScroll: 0,
        })
      : null,
  );
  // The list's scroll when the last editor closed, to put it back.
  const [returnScroll, setReturnScroll] = useState<number | null>(null);
  if ((session?.identity ?? null) !== identity) {
    if (session && identity && alias === identity) {
      setSession({ ...session, identity, param: param! });
      setAlias(null);
    } else {
      if (session && !identity && session.fromList)
        setReturnScroll(session.listScroll);
      setSession(
        param && identity
          ? begin(param, identity, data, openRecord, {
              fromList: session === null,
              listScroll: session === null ? listScroll() : 0,
            })
          : null,
      );
    }
  }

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

  // A reference table's rows, read page by page; cancelled when the
  // session ends.
  const loadingKey =
    session?.state === "loading" && session.param.kind === "reference"
      ? session.key
      : null;
  const loadingId = session?.param.id ?? null;
  const [retry, setRetry] = useState(0);
  const latestMessage = useRef(messageOf);
  latestMessage.current = messageOf;
  useEffect(() => {
    if (!loadingKey || !loadingId) return;
    const controller = new AbortController();
    const update = (next: Partial<EditorSession>) =>
      setSession((current) =>
        current?.key === loadingKey
          ? ({ ...current, ...next } as EditorSession)
          : current,
      );
    readReference(
      workspaceId,
      loadingId,
      (loaded, total) =>
        update({ state: "loading", progress: { loaded, total } }),
      controller.signal,
    ).then(
      (reference) => {
        if (!controller.signal.aborted)
          update({ state: "ready", initial: reference });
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
  }, [loadingKey, loadingId, workspaceId, retry]);

  /** Reads a reference table again after a failure. */
  const reload = () => {
    setSession((current) =>
      current?.state === "failed"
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
        // A reference table reads nothing.
        initial === null || "datasetId" in initial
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
    /** The list's scroll to restore once, after an editor closed. */
    returnScroll,
    clearReturnScroll: () => setReturnScroll(null),
    /** The open item was saved: its id and project (and a new one's URL). */
    saved(id: string, projectId: string | null) {
      if (!session) return;
      setSaved({ key: session.key, id, projectId });
      // A new preparation or model has its own URL from its first save
      // on, in place, so a reload opens it again.
      if (session.param.id === "new" && session.param.kind !== "reference") {
        setAlias(editorIdentity({ kind: session.param.kind, id }));
        shallow({ [session.param.kind]: id, source: null });
      }
    },
    /** The open item moved to another project. */
    moved(projectId: string | null) {
      if (record) setSaved({ ...record, projectId });
    },
  };
}
