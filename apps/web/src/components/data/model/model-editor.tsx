"use client";
import { useEffect, useState, type ReactNode } from "react";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { useUrlState } from "@/components/page/use-url-state";
import { GuardedFlyout } from "@/components/guarded-flyout";
import { dataErrorKey } from "@/lib/data-editing";
import { useNotify } from "@/lib/notify/notify-provider";
import { DefinitionHistory } from "../editor/definition-history";
import { EditorFrame } from "../editor/editor-frame";
import { modelHeader } from "./model-header";
import { ModelPane } from "./model-pane";
import { ModelPreview } from "./model-preview";
import { useModelEditor, type ModelEditorProps } from "./use-model-editor";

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
  menuActions?: ReactNode;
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
    notice,
    inputMetadata,
    restore,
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
  const header = modelHeader(editor, {
    onHistory: () => setHistoryOpen(true),
    menuActions,
  });
  // One banner: what failed last, else the input versions (failed, with
  // Try again, or loading). The preview's own failure stays in its pane.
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
        <GuardedFlyout
          open={historyOpen}
          onOpenChange={setHistoryOpen}
          title={t("modelEditor.history")}
          description={title}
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
            kind="models"
            id={record.id}
            publishedVersion={record.publishedVersion}
            restoredFromVersion={record.restoredFromVersion}
            disabled={!!busy}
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
