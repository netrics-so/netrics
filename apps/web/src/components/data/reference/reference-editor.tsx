"use client";
import type { ReactNode } from "react";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { editorBanner } from "../editor/editor-banner";
import { EditorFrame } from "../editor/editor-frame";
import { PasteFlyout } from "./paste-flyout";
import { ReferenceFields } from "./reference-fields";
import { ReferenceRows } from "./reference-rows";
import {
  useReferenceEditor,
  type ReferenceEditorProps,
} from "./use-reference-editor";

/**
 * The reference table editor (spec "Editor frame"): EditorFrame with the
 * table's name, fields and retention at the left and its rows as an
 * editable grid at the right. It renders the page itself (`<Page
 * width="full" fill>`), so its host puts it straight into the shell's
 * <main>. Save is the one action (a reference table has no draft: saving
 * replaces its rows, as before, without a question); Paste a table sits
 * beside it, in the "…" menu on phones. Unsaved changes, an open flyout
 * and a cell being edited included, go to the host through `onDirty`.
 */
export function ReferenceEditor({
  backHref,
  initialSplit = 0.5,
  notice,
  ...props
}: ReferenceEditorProps & {
  /** The list this editor closes onto (Back to data). */
  backHref: string;
  /** The divider's place from the split cookie (parseSplit). */
  initialSplit?: number;
  /** The host's banner about this item. */
  notice?: ReactNode;
}) {
  const editor = useReferenceEditor(props);
  const { t, busy, error, progress, dirty, initial } = editor;
  // Nothing typed yet (a new table too): nothing to save, as in the
  // other editors.
  const nothingToSave = !dirty;
  // One banner: a save conflict's choice (#1207), else the save's
  // progress, else what failed last.
  const banner = editor.conflictBanner ? (
    editor.conflictBanner
  ) : progress ? (
    <Banner
      tone="info"
      role="status"
      title={t("referenceSaveProgress", progress)}
    />
  ) : error ? (
    <Banner tone="error" role="alert" title={error} />
  ) : null;
  return (
    <>
      <EditorFrame
        title={editor.title}
        description={t(initial ? "referenceEditHint" : "referenceHint")}
        back={{ href: backHref, label: t("back"), onFollow: editor.onClose }}
        primaryAction={
          <Button
            icon="check"
            loading={busy}
            disabled={nothingToSave}
            disabledReason={
              nothingToSave ? t("referenceEditor.nothingToSave") : undefined
            }
            onClick={() => void editor.save()}
          >
            {t(busy ? "saving" : "saveReference")}
          </Button>
        }
        actions={[
          {
            label: t("referenceEditor.pasteTitle"),
            disabled: busy,
            onClick: () => editor.setPasteOpen(true),
          },
        ]}
        moreLabel={t("referenceEditor.more")}
        banner={editorBanner(notice, banner)}
        edit={<ReferenceFields editor={editor} />}
        preview={<ReferenceRows editor={editor} />}
        splitKey="reference"
        initialSplit={initialSplit}
        pane={editor.pane}
        onPaneChange={editor.setPane}
        labels={{
          divider: t("referenceEditor.divider"),
          panes: t("referenceEditor.panes"),
          edit: t("referenceEditor.edit"),
          preview: t("referenceEditor.preview"),
        }}
      />
      {editor.confirmation.dialog}
      {/* A field's question, and a reading its values chose against the
          page's notation, are said when they appear, whichever pane shows;
          one region per field, so a change in one field does not say the
          others' again (#1181). */}
      {editor.fields.map((field) => {
        const question = editor.readingQuestions[field.id];
        const said =
          question && (!question.answered || question.byValues)
            ? t("referenceEditor.readingAnnounce", {
                field: field.name,
                question: question.byValues
                  ? t("referenceEditor.readingByValues", {
                      count: question.count,
                      value: question.value,
                      meaning: question.answers[0].meaning,
                    })
                  : t("referenceEditor.readingQuestion", {
                      count: question.count,
                      value: question.value,
                    }),
              })
            : "";
        return (
          <span
            key={field.id}
            aria-live="polite"
            data-reading-announce={field.id}
            className="sr-only"
          >
            {said}
          </span>
        );
      })}
      {editor.pasteOpen ? (
        <PasteFlyout
          open
          table={editor.title}
          onImport={editor.importTable}
          onClose={() => editor.setPasteOpen(false)}
          onDirtyChange={editor.setItemDirty}
        />
      ) : null}
    </>
  );
}
