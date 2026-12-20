"use client";
import type { ReactNode } from "react";
import { draftBanner, editorBanner } from "../editor/editor-banner";
import { EditorFrame } from "../editor/editor-frame";
import { HistoryFlyout, useHistoryParam } from "../editor/history-flyout";
import { modelHeader } from "./model-header";
import { ModelPane } from "./model-pane";
import { ModelPreview } from "./model-preview";
import { useModelEditor, type ModelEditorProps } from "./use-model-editor";
import type { PageActions } from "@netrics/ui/components/page-header";

/**
 * The model editor (spec "Editor frame"): EditorFrame with the model's
 * parts in tabs at the left and its preview at the right. It renders the
 * page itself (`<Page width="full" fill>`), so its host puts it straight
 * into the shell's <main>. Unsaved changes go to the host through
 * `onDirty` (the Data page's leave guard asks for links, the palette and
 * Back; its `onClose` asks at Back to data); the result of save and
 * publish is a notice, a failure one banner.
 */
export function ModelEditor({
  backHref,
  initialSplit = 0.5,
  menuActions,
  notice: hostNotice,
  ...props
}: ModelEditorProps & {
  /** The list this editor closes onto (Back to data). */
  backHref: string;
  /** The divider's place from the split cookie (parseSplit). */
  initialSplit?: number;
  /** The host's actions for the overflow menu (Move to project, Delete). */
  menuActions?: PageActions;
  /** The host's banner about this item (a delete it refused). */
  notice?: ReactNode;
}) {
  const editor = useModelEditor(props);
  const {
    t,
    title,
    workspaceId,
    confirmation,
    record,
    busy,
    dirty,
    error,
    conflictBanner,
    inputMetadata,
    restore,
    onClose,
  } = editor;
  // Opened by the list's History item (`&history=1`), or from the menu.
  const [historyOpen, setHistoryOpen] = useHistoryParam(!!record);
  const header = modelHeader(editor, {
    onHistory: () => setHistoryOpen(true),
    menuActions,
  });
  // One banner: a save conflict's choice, else what failed last, else
  // the input versions (failed, with
  // Try again, or loading). The preview's own failure stays in its pane.
  const banner = draftBanner({
    t,
    inputs: inputMetadata,
    error,
    conflict: conflictBanner,
  });
  return (
    <>
      <EditorFrame
        {...header}
        back={{ href: backHref, label: t("back"), onFollow: onClose }}
        banner={editorBanner(hostNotice, banner)}
        edit={<ModelPane editor={editor} />}
        preview={<ModelPreview editor={editor} />}
        splitKey="model"
        initialSplit={initialSplit}
        pane={editor.parts.pane}
        onPaneChange={editor.parts.setPane}
        labels={{
          divider: t("modelEditor.divider"),
          panes: t("modelEditor.panes"),
          edit: t("modelEditor.edit"),
          preview: t("modelEditor.preview"),
        }}
      />
      {confirmation.dialog}
      {record ? (
        <HistoryFlyout
          open={historyOpen}
          onOpenChange={setHistoryOpen}
          title={t("modelEditor.history")}
          description={title}
          workspaceId={workspaceId}
          kind="models"
          record={record}
          disabled={!!busy}
          unsaved={dirty}
          restore={restore}
        />
      ) : null}
    </>
  );
}
