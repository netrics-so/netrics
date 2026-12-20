"use client";

import type { PageActions } from "@netrics/ui/components/page-header";
import {
  Fragment,
  type Dispatch,
  type ReactNode,
  type RefObject,
  type SetStateAction,
} from "react";

import type {
  ModelDraft,
  PreparationDraft,
  ReferenceTable,
  DataWorkspace as WorkspaceData,
} from "@/lib/data-api";
import { useT } from "@/lib/i18n/client";
import type { SplitKey } from "@/lib/preferences";

import type { useDataDelete } from "./data-delete";
import type { EditorSession, useDataEditor } from "./editor/use-data-editor";
import { ModelEditor } from "./model/model-editor";
import type { useMoveToProject } from "./move-to-project";
import { PreparationEditor } from "./preparation/preparation-editor";
import { ReferenceEditor } from "./reference/reference-editor";

/**
 * The Data page's open editor (preparation, model or reference table):
 * the editor is the page (EditorFrame, `<Page fill>`), straight in the
 * shell's <main> without the list's header and tabs, with the host's
 * Move to project and Delete in its menu and the page's dialogs beside
 * it. The page owns the state; this only wires it to the editor.
 */
export function EditorHost({
  session,
  workspaceId,
  listHref,
  split,
  editor,
  scope,
  projects,
  deleter,
  deleteBlocked,
  moveTo,
  savedName,
  anchor,
  confirmation,
  leaveDialog,
  setData,
  setDirty,
  refresh,
  close,
  toList,
}: {
  /** A ready session of a preparation, a model or a reference table. */
  session: EditorSession & { state: "ready" };
  workspaceId: string;
  listHref: string;
  split?: Record<SplitKey, number> | undefined;
  editor: ReturnType<typeof useDataEditor>;
  /** The active project: a new item starts in it. */
  scope: { active: string | null };
  projects: readonly { id: string }[];
  deleter: ReturnType<typeof useDataDelete>;
  deleteBlocked: string | null;
  moveTo: ReturnType<typeof useMoveToProject>;
  /** The open item's name as the lists know it. */
  savedName: string;
  anchor: RefObject<HTMLSpanElement | null>;
  confirmation: { dialog: ReactNode };
  leaveDialog: ReactNode;
  setData: Dispatch<SetStateAction<WorkspaceData>>;
  setDirty: (dirty: boolean) => void;
  refresh: () => Promise<void>;
  close: () => Promise<void>;
  toList: () => Promise<void>;
}) {
  const t = useT("data");
  if (session.param.kind === "preparation" || session.param.kind === "model") {
    // The rebuilt editors are the page (EditorFrame, `<Page fill>`):
    // straight in the shell's <main>, without the list's header and tabs.
    const { param, initial: record, key } = session;
    const saved = editor.record;
    const kind = param.kind;
    // Move to project and Delete, once the item is saved.
    const menuActions: PageActions = saved
      ? [
          (projects.length > 0 || !!saved.projectId) && {
            label: t("moveToProject.action"),
            icon: "folder",
            onClick: moveTo.open,
          },
          {
            label: t("delete.action"),
            icon: "trash",
            tone: "danger",
            disabled: deleteBlocked !== null || deleter.deleting !== null,
            disabledReason: deleteBlocked ?? undefined,
            onClick: () => void deleter.ask(kind, saved.id, savedName),
          },
        ]
      : [];
    return (
      <>
        {kind === "model" ? (
          <ModelEditor
            key={key}
            workspaceId={workspaceId}
            backHref={listHref}
            initialSplit={split?.model}
            sources={editor.sources}
            projectId={scope.active}
            initial={record as ModelDraft | null}
            notice={deleter.notice}
            menuActions={menuActions}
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
            menuActions={menuActions}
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
        )}
        {/* Finds the scroll container; takes no room. */}
        <span ref={anchor} hidden />
        <Fragment key="move">{moveTo.dialog}</Fragment>
        <Fragment key="delete">{deleter.dialog}</Fragment>
        <Fragment key="close">{confirmation.dialog}</Fragment>
        <Fragment key="leave">{leaveDialog}</Fragment>
      </>
    );
  }
  // The reference editor is the page too (EditorFrame).
  const { initial: record, key } = session;
  return (
    <>
      <ReferenceEditor
        key={key}
        workspaceId={workspaceId}
        backHref={listHref}
        initialSplit={split?.reference}
        initial={(record as ReferenceTable | null) ?? undefined}
        notice={deleter.notice}
        onDirty={setDirty}
        onClose={() => void close()}
        onLoaded={editor.reopen}
        onSaved={() => {
          setDirty(false);
          void toList();
          void refresh();
        }}
      />
      {/* Finds the scroll container; takes no room. */}
      <span ref={anchor} hidden />
      <Fragment key="close">{confirmation.dialog}</Fragment>
      <Fragment key="leave">{leaveDialog}</Fragment>
    </>
  );
}
