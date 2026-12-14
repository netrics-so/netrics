"use client";
import { useEffect, useState, type ReactNode } from "react";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { useUrlState } from "@/components/page/use-url-state";
import { GuardedFlyout } from "@/components/guarded-flyout";
import { dataErrorKey } from "@/lib/data-editing";
import { useNotify } from "@/lib/notify/notify-provider";
import { preparationFieldName } from "@/lib/preparation-editing";
import { DefinitionHistory } from "../editor/definition-history";
import { EditorFrame } from "../editor/editor-frame";
import { preparationHeader } from "./preparation-header";
import { PreparationPreview } from "./preparation-preview";
import { PreparationSteps } from "./preparation-steps";
import {
  usePreparationEditor,
  type PreparationEditorProps,
} from "./use-preparation-editor";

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
  menuActions?: ReactNode;
  /** The host's banner about this item (a delete it refused). */
  notice?: ReactNode;
}) {
  const editor = usePreparationEditor(props);
  const {
    t,
    workspaceId,
    confirmation,
    error,
    notice,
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
  const notify = useNotify();
  useEffect(() => {
    if (notice) notify({ kind: "success", title: notice });
  }, [notice, notify]);
  // Opened by the list's History item (`&history=1`), or from the menu.
  // The parameter is taken once, as the editor opens (before anything is
  // unsaved): out of the URL at once, so closing the flyout and reloading
  // never opens it again.
  const url = useUrlState();
  const asked = url.get("history") === "1";
  const [historyOpen, setHistoryOpen] = useState(asked && !!record);
  const { shallow } = url;
  useEffect(() => {
    if (asked) shallow({ history: null });
  }, [asked, shallow]);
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
  const banner = inputMetadata.error ? (
    <Banner
      tone="error"
      role="alert"
      title={t(`errors.${dataErrorKey(inputMetadata.error)}`)}
      action={
        <Button variant="secondary" size="small" onClick={inputMetadata.retry}>
          {t("retry")}
        </Button>
      }
    />
  ) : error ? (
    <Banner tone="error" role="alert" title={error} />
  ) : stepMessage ? (
    <Banner tone="error" role="alert" title={stepMessage} />
  ) : inputMetadata.loading ? (
    <Banner tone="info" role="status" title={t("loadingInputVersions")} />
  ) : null;
  return (
    <>
      <EditorFrame
        {...header}
        back={{ href: backHref, label: t("back"), onFollow: onClose }}
        banner={
          hostNotice && banner ? (
            <>
              {hostNotice}
              {banner}
            </>
          ) : (
            (hostNotice ?? banner)
          )
        }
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
        <GuardedFlyout
          open={historyOpen}
          onOpenChange={setHistoryOpen}
          title={t("preparationEditor.history")}
          description={header.title}
          closeLabel={t("close")}
          footer={
            <Button variant="secondary" onClick={() => setHistoryOpen(false)}>
              {t("close")}
            </Button>
          }
        >
          <DefinitionHistory
            embedded
            workspaceId={workspaceId}
            kind="preparations"
            id={record.id}
            publishedVersion={record.publishedVersion}
            restoredFromVersion={record.restoredFromVersion}
            disabled={!!busy || formOpen}
            unsaved={dirty}
            onRestore={async (version) => {
              await restore(version);
              setHistoryOpen(false);
            }}
            onAdoptLatest={() => restore()}
          />
        </GuardedFlyout>
      ) : null}
    </>
  );
}
