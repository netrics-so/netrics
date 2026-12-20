"use client";
import type { ReactNode } from "react";
import { preparationFieldName } from "@/lib/preparation-editing";
import { draftBanner, editorBanner } from "../editor/editor-banner";
import { EditorFrame } from "../editor/editor-frame";
import { HistoryFlyout, useHistoryParam } from "../editor/history-flyout";
import { preparationHeader } from "./preparation-header";
import { PreparationPreview } from "./preparation-preview";
import { PreparationSteps } from "./preparation-steps";
import {
  usePreparationEditor,
  type PreparationEditorProps,
} from "./use-preparation-editor";
import type { PageActions } from "@netrics/ui/components/page-header";

/**
 * The preparation editor (spec "Editor frame"): EditorFrame with the
 * steps at the left and the sample at the right. It renders the page
 * itself (`<Page width="full" fill>`), so its host puts it straight into
 * the shell's <main>. Unsaved changes go to the host through `onDirty`
 * (the Data page's leave guard asks for links, the palette and Back);
 * the result of save and publish is a notice, a failure one banner.
 */
export function PreparationEditor({
  backHref,
  initialSplit = 0.5,
  menuActions,
  notice: hostNotice,
  ...props
}: PreparationEditorProps & {
  /** The list this editor closes onto (Back to data). */
  backHref: string;
  /** The divider's place from the split cookie (parseSplit). */
  initialSplit?: number;
  /** The host's actions for the overflow menu (Move to project, Delete). */
  menuActions?: PageActions;
  /** The host's banner about this item (a delete it refused). */
  notice?: ReactNode;
}) {
  const editor = usePreparationEditor(props);
  const {
    t,
    workspaceId,
    confirmation,
    error,
    inputMetadata,
    record,
    busy,
    formOpen,
    dirty,
    restore,
    shownStepError,
    listGraph,
    sources,
    fields,
    onClose,
  } = editor;
  // Opened by the list's History item (`&history=1`), or from the menu.
  const [historyOpen, setHistoryOpen] = useHistoryParam(!!record);
  const header = preparationHeader(editor, {
    onHistory: () => setHistoryOpen(true),
    menuActions,
  });
  // One banner: what failed last, else the failed step (also marked at
  // the step), else the input versions while they load.
  const stepMessage = shownStepError
    ? t("stepFailed", { message: t(`errors.${shownStepError.key}`) }) +
      (shownStepError.fieldId
        ? " " +
          t("stepFailedColumn", {
            column: preparationFieldName(
              listGraph,
              sources,
              shownStepError.fieldId,
              fields,
            ),
          })
        : "")
    : null;
  const banner = draftBanner({
    t,
    inputs: inputMetadata,
    error,
    failure: stepMessage,
    conflict: editor.conflictBanner,
  });
  return (
    <>
      <EditorFrame
        {...header}
        back={{ href: backHref, label: t("back"), onFollow: onClose }}
        banner={editorBanner(hostNotice, banner)}
        edit={<PreparationSteps editor={editor} />}
        preview={<PreparationPreview editor={editor} />}
        splitKey="preparation"
        initialSplit={initialSplit}
        labels={{
          divider: t("preparationEditor.divider"),
          panes: t("preparationEditor.panes"),
          edit: t("preparationEditor.edit"),
          preview: t("preparationEditor.preview"),
        }}
      />
      {confirmation.dialog}
      {record ? (
        <HistoryFlyout
          open={historyOpen}
          onOpenChange={setHistoryOpen}
          title={t("preparationEditor.history")}
          description={header.title}
          workspaceId={workspaceId}
          kind="preparations"
          record={record}
          disabled={!!busy || formOpen}
          unsaved={dirty}
          restore={restore}
        />
      ) : null}
    </>
  );
}
