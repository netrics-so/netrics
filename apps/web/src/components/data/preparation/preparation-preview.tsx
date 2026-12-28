"use client";
import { formatDataFormula } from "@netrics/domain";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { Switch } from "@netrics/ui/components/switch";
import { writeAutoPreview } from "@/lib/auto-preview";
import { PreviewNotes } from "../preview-notes";
import { PreviewTable } from "../preview-table";
import { SamplePager } from "../sample-pager";
import { browserStorage } from "./preparation-drafts";
import { RejectedRows } from "./rejected-rows";
import type { PreparationEditorController } from "./use-preparation-editor";

/**
 * The editor's right pane: the selected step's sample (or the open form's
 * draft once it previewed), the automatic preview switch, the sample's
 * state, its notes and pages, and a calculation's formula. A step error
 * is not repeated here: it shows at its step and in the page's banner.
 */
export function PreparationPreview({
  editor: {
    t,
    graph,
    selected,
    busy,
    inputMetadata,
    formOpen,
    adding,
    editing,
    preview,
    previewStale,
    proposal,
    focusRequest,
    shownStepError,
    drafts: {
      draftNodes,
      draftShown,
      draftLoading,
      draftFailure,
      draftMessage,
      autoPreview,
      setAutoPreview,
    },
    draftTarget,
    draftUnchanged,
    draftKey,
    previewDraft,
    show,
    record,
  },
}: {
  editor: PreparationEditorController;
}) {
  // An open form shows its draft's sample once one previewed (#950); what
  // goes with the sample comes from the target that produced it.
  const shownDraft = formOpen && !draftUnchanged ? draftShown : null;
  const shownSample = shownDraft ? shownDraft.sample : preview;
  const shownNode = shownDraft
    ? shownDraft.target.graph.nodes.find(
        (node) => node.id === shownDraft.target.output,
      )
    : graph.nodes.find((node) => node.id === selected);
  const shownCalculation =
    shownNode?.type === "calculate" ? shownNode : undefined;
  // A cast step's own rejected rows (#1182), never the whole graph's, and
  // only from that step's own sample: while a newly selected step's sample
  // loads (or after it failed) the previous step's sample is still shown,
  // and its count is not this step's.
  const sampleStep = shownDraft ? shownDraft.target.output : preview?.step;
  const rejected =
    shownNode?.type === "cast" && sampleStep === shownNode.id
      ? (shownSample?.rejectedRows ?? 0)
      : 0;
  // Out of date: a shown draft sample is when the form's newer step failed
  // (or was refused on apply); the step's own sample when its last check
  // failed or the open form's step fails.
  const draftFailed = !!draftFailure || !!draftMessage;
  const sampleStale = shownDraft
    ? !!proposal || draftFailed
    : previewStale || (formOpen && !proposal && draftFailed);
  // A page of the shown draft sample would replace the newer step's
  // preview that is waiting or running, so paging waits for it.
  const pagingWaits =
    !!shownDraft && autoPreview && !!draftKey && draftKey !== shownDraft.key;
  const draftIncomplete = (!!adding || !!editing) && draftNodes === null;
  // An open form previews its step as it stands; with no step to preview
  // (incomplete, or a change the editor refuses) there is nothing to ask.
  const draftUnpreviewable = (!!adding || !!editing) && !draftTarget;
  const status = draftIncomplete
    ? t("stepIncomplete")
    : shownSample && sampleStale
      ? t("sampleOutdated")
      : null;
  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col gap-3 p-1">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h2 className="m-0 text-lg font-semibold text-ink">{t("sample")}</h2>
          <p className="m-0 text-sm text-ink-muted">{t("sampleHint")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Switch
            label={t("autoPreview")}
            checked={autoPreview}
            onCheckedChange={(checked) => {
              setAutoPreview(checked);
              writeAutoPreview(browserStorage(), checked);
            }}
          />
          <Button
            variant="secondary"
            size="small"
            icon="refresh"
            disabled={
              !!busy ||
              inputMetadata.loading ||
              !!inputMetadata.error ||
              !selected ||
              draftUnpreviewable
            }
            onClick={() => {
              // An open form previews its step as it stands.
              if (draftKey && draftTarget) previewDraft(draftTarget, 0, 0);
              else void show(graph, selected).catch(() => undefined);
            }}
          >
            {t(busy === "preview" ? "previewing" : "preview")}
          </Button>
        </div>
      </div>
      {draftMessage && !shownStepError ? (
        <Banner tone="error" role="alert" title={draftMessage} />
      ) : null}
      {status ? (
        <p role="status" className="m-0 text-[13px] text-warn-ink">
          {status}
        </p>
      ) : null}
      <PreviewNotes warnings={shownSample?.warnings ?? []} />
      {rejected > 0 ? (
        <RejectedRows
          count={rejected}
          examples={shownSample?.rejectedExamples ?? []}
          t={t}
        />
      ) : null}
      <div className="min-h-60 flex-1">
        {!graph.nodes.length ? (
          // Nothing to preview yet: says what makes it appear (the
          // steps' pane says "Choose a dataset first.").
          <EmptyState
            icon="table"
            title={t("preparationEditor.previewNeedsSource")}
          />
        ) : (
          <PreviewTable
            inPane
            label={t("sample")}
            fields={shownSample?.fields ?? []}
            rows={shownSample?.rows ?? []}
            loading={busy === "preview"}
            refreshing={draftLoading}
            focusColumn={shownCalculation?.fieldId}
            focusRequest={focusRequest}
          />
        )}
      </div>
      {shownSample ? (
        <SamplePager
          sample={shownSample}
          disabled={!!busy || draftLoading || pagingWaits}
          onPage={(offset) => {
            // The rows shown are paged, whatever the form says now.
            if (shownDraft) previewDraft(shownDraft.target, offset, 0);
            else
              void show(graph, selected, false, record, offset).catch(
                () => undefined,
              );
          }}
        />
      ) : null}
      {shownCalculation && shownSample ? (
        <p
          role="note"
          aria-label={t("formula")}
          className="m-0 rounded-control bg-subtle px-3 py-2 font-mono text-[13px] break-all text-ink"
        >
          {formatDataFormula(shownCalculation.expression, shownSample.fields)}
        </p>
      ) : null}
    </div>
  );
}
