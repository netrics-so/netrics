"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { PreparationGraph, PreparationNode } from "@netrics/domain";
import { canonicalJson } from "@netrics/domain";
import { previewPreparation, type PreparationDraft } from "@/lib/data-api";
import {
  appendPreparation,
  dataErrorKey,
  dataErrorLocation,
  preparationAt,
} from "@/lib/data-editing";
import { createPreviewScheduler, readAutoPreview } from "@/lib/auto-preview";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import {
  preparationKey,
  preparationStepErrorKey,
  preparationStepFailure,
  replacePreparationStep,
} from "@/lib/preparation-editing";
import type { SamplePage } from "../sample-pager";

/** A graph and the step of it a sample shows. */
export type PreviewTarget = { graph: PreparationGraph; output: string };
/** Equal exactly when two targets preview the same rows. */
export const targetKey = (target: PreviewTarget) =>
  preparationKey(target.graph) + "\n" + target.output;

/** What an automatic preview of a step form's draft returned (#950). */
type DraftOutcome = {
  target: PreviewTarget;
} & (
  | { result: Awaited<ReturnType<typeof previewPreparation>> }
  | { failure: unknown }
);

/** This browser's local storage, or null where reading it throws. */
export function browserStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/**
 * The open step form's draft (#950) and its automatic preview: what the
 * form reports, the sample it previewed, its failure, and the switch.
 */
export function useDraftState() {
  // The open step form's step as it stands (#950): null while it is
  // incomplete, undefined before the form reports.
  const [draftNodes, setDraftNodes] = useState<
    PreparationNode[] | null | undefined
  >(undefined);
  // The sample of the last draft that previewed, with the target that
  // produced it (paging, the formula summary and the out-of-date note follow
  // that target, not the form's newer state), its failure, and whether a
  // newer draft's preview is running. The shown sample stays until a newer
  // one arrives, dimmed while it runs.
  const [draftShown, setDraftShown] = useState<{
      target: PreviewTarget;
      key: string;
      sample: SamplePage;
    } | null>(null),
    [draftLoading, setDraftLoading] = useState(false),
    [draftFailure, setDraftFailure] = useState<{
      graph: PreparationGraph;
      signature: string;
      nodeId: string;
      fieldId?: string;
      key: ReturnType<typeof preparationStepErrorKey>;
    } | null>(null),
    [draftMessage, setDraftMessage] = useState<string | null>(null);
  // Remembered per browser; read after hydration, so the server markup and
  // the first render agree.
  const [autoPreview, setAutoPreview] = useState(true);
  useEffect(() => {
    setAutoPreview(readAutoPreview(browserStorage()));
  }, []);
  const draftOutcome = useRef<(outcome: DraftOutcome) => void>(() => {});
  const [scheduler] = useState(() =>
    createPreviewScheduler<DraftOutcome>({
      onStart: () => setDraftLoading(true),
      onResult: (outcome) => draftOutcome.current(outcome),
      onError: () => setDraftLoading(false),
    }),
  );
  useEffect(() => () => scheduler.cancel(), [scheduler]);
  return {
    draftNodes,
    setDraftNodes,
    draftShown,
    setDraftShown,
    draftLoading,
    setDraftLoading,
    draftFailure,
    setDraftFailure,
    draftMessage,
    setDraftMessage,
    autoPreview,
    setAutoPreview,
    draftOutcome,
    scheduler,
  };
}

/** Closing the step form drops its draft, its sample and its proposal. */
export function useDraftReset({
  drafts: {
    scheduler,
    setDraftNodes,
    setDraftShown,
    setDraftLoading,
    setDraftFailure,
    setDraftMessage,
  },
  adding,
  editing,
  setProposal,
}: {
  drafts: ReturnType<typeof useDraftState>;
  adding: boolean;
  editing: object | null;
  setProposal: (proposal: PreparationGraph | null) => void;
}) {
  useEffect(() => {
    if (!adding && !editing) {
      setProposal(null);
      scheduler.cancel();
      setDraftNodes(undefined);
      setDraftShown(null);
      setDraftLoading(false);
      setDraftFailure(null);
      setDraftMessage(null);
    }
  }, [adding, editing, scheduler]);
}

/**
 * The graph the open form's draft would make, and its automatic preview
 * after a pause in typing (#950).
 */
export function useDraftPreview({
  drafts: {
    draftNodes,
    setDraftShown,
    setDraftLoading,
    setDraftFailure,
    setDraftMessage,
    autoPreview,
    draftOutcome,
    scheduler,
  },
  workspaceId,
  record,
  graph,
  adding,
  editing,
  currentOutput,
  setProposal,
  t,
}: {
  drafts: ReturnType<typeof useDraftState>;
  workspaceId: string;
  record: PreparationDraft | null;
  graph: PreparationGraph;
  adding: boolean;
  editing: { node: PreparationNode } | null;
  currentOutput: string;
  setProposal: (proposal: PreparationGraph | null) => void;
  t: WebTranslator<"data">;
}) {
  // The graph the open form's draft would make, and the step it previews:
  // the edited step, or the output a new step is appended to.
  const draftTarget = useMemo(() => {
    if (!draftNodes || (!adding && !editing)) return null;
    try {
      return editing
        ? {
            graph: replacePreparationStep(graph, editing.node.id, draftNodes),
            output: editing.node.id,
          }
        : {
            graph: appendPreparation(graph, draftNodes, currentOutput),
            output: currentOutput,
          };
    } catch {
      // A change the editor refuses (PreparationEditError) previews nothing.
      return null;
    }
  }, [draftNodes, adding, editing, graph, currentOutput]);
  // An edit form whose step is unchanged shows the step's own sample.
  const graphKey = useMemo(() => preparationKey(graph), [graph]);
  const draftUnchanged =
    !!editing &&
    !!draftTarget &&
    preparationKey(draftTarget.graph) === graphKey;
  const draftKey =
    draftTarget && !draftUnchanged ? targetKey(draftTarget) : null;
  function previewDraft(target: PreviewTarget, offset: number, delay?: number) {
    const saved = record
      ? { id: record.id, version: record.version }
      : undefined;
    scheduler.schedule(
      (signal) =>
        previewPreparation(
          workspaceId,
          preparationAt(target.graph, target.output),
          saved,
          { offset, signal },
        ).then(
          (result): DraftOutcome => ({ target, result }),
          (failure: unknown): DraftOutcome => {
            // An aborted request is superseded: the scheduler drops it.
            if (signal.aborted) throw failure;
            return { target, failure };
          },
        ),
      delay,
    );
  }
  useEffect(() => {
    draftOutcome.current = (outcome) => {
      setDraftLoading(false);
      if ("result" in outcome) {
        const table = outcome.result.outputs[outcome.target.output];
        if (table)
          setDraftShown({
            target: outcome.target,
            key: targetKey(outcome.target),
            sample: { ...table, warnings: outcome.result.warnings },
          });
        setDraftFailure(null);
        setDraftMessage(null);
        return;
      }
      // The last sample that worked stays, marked out of date; the failure
      // points at its step and column like a refused change does.
      const step = preparationStepFailure(
        dataErrorLocation(outcome.failure),
        outcome.target.graph,
      );
      if (step) {
        setDraftFailure({
          graph: outcome.target.graph,
          signature: canonicalJson(outcome.target.graph),
          ...step,
          key: preparationStepErrorKey(
            outcome.failure,
            outcome.target.graph,
            step.nodeId,
          ),
        });
        setDraftMessage(null);
      } else {
        setDraftFailure(null);
        setDraftMessage(t(`errors.${dataErrorKey(outcome.failure)}`));
      }
    };
  });
  // Each change to the open form's step previews it after a pause in typing;
  // an incomplete step keeps the last sample. A refused change's marker
  // gives way to the edit that follows it.
  useEffect(() => {
    if (!draftKey || !draftTarget) {
      scheduler.cancel();
      setDraftLoading(false);
      if (draftUnchanged) {
        setDraftShown(null);
        setDraftFailure(null);
        setDraftMessage(null);
      }
      return;
    }
    setProposal(null);
    if (autoPreview) previewDraft(draftTarget, 0);
    else {
      // Previewed on request only: a preview still waiting for the pause
      // is dropped, and a failure of an earlier draft no longer describes
      // this one.
      scheduler.cancel();
      setDraftLoading(false);
      setDraftFailure(null);
      setDraftMessage(null);
    }
    // draftKey stands for draftTarget; previewDraft reads the current record.
  }, [draftKey, autoPreview]);
  return { draftTarget, draftUnchanged, draftKey, previewDraft };
}
