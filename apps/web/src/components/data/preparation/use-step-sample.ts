"use client";
import { useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { PreparationGraph } from "@netrics/domain";
import { canonicalJson } from "@netrics/domain";
import { previewPreparation, type PreparationDraft } from "@/lib/data-api";
import {
  preparationAt,
  dataErrorKey,
  dataErrorLocation,
} from "@/lib/data-editing";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import {
  preparationStepFailure,
  preparationStepErrorKey,
} from "@/lib/preparation-editing";
import type { EditorBusy } from "../editor/use-draft-record";
import type { SamplePage } from "../sample-pager";

/**
 * The preparation editor's sample: the page of rows a step shows, whether
 * it is out of date, the step a failed check marked, and `show`, which
 * checks a graph and fetches a step's sample (the latest request wins).
 */
export function useStepSample({
  workspaceId,
  record,
  setBusy,
  setError,
  setNotice,
  setSelected,
  t,
}: {
  workspaceId: string;
  /** The saved draft a check reads against by default. */
  record: PreparationDraft | null;
  setBusy: Dispatch<SetStateAction<EditorBusy | null>>;
  setError: Dispatch<SetStateAction<string | null>>;
  setNotice: Dispatch<SetStateAction<string | null>>;
  setSelected: Dispatch<SetStateAction<string>>;
  t: WebTranslator<"data">;
}) {
  const [preview, setPreview] = useState<SamplePage | null>(null),
    [previewState, setPreviewState] = useState(""),
    // The sample is the last valid one, from before a check that failed.
    [previewStale, setPreviewStale] = useState(false);
  // A data error attributed to one step, kept with the graph it was found in.
  // It is shown only while that graph is the current one, so undo, edits and
  // restores never leave a marker on a step that changed or no longer exists.
  const [stepError, setStepError] = useState<{
    graph: string;
    nodeId: string;
    fieldId?: string;
    key: ReturnType<typeof preparationStepErrorKey>;
  } | null>(null);
  const request = useRef(0);
  // Counts explicit selections whose sample arrived: the table scrolls to
  // the step's column on each.
  const [focusRequest, setFocusRequest] = useState(0);
  /** Mark the failing step when the error names one in `failed`; otherwise show the banner. */
  function reportFailure(failure: unknown, failed: PreparationGraph) {
    const step = preparationStepFailure(dataErrorLocation(failure), failed);
    if (step)
      setStepError({
        graph: canonicalJson(failed),
        ...step,
        key: preparationStepErrorKey(failure, failed, step.nodeId),
      });
    else setError(t(`errors.${dataErrorKey(failure)}`));
    return step;
  }
  async function show(
    next: PreparationGraph,
    output: string,
    validateAll = false,
    // The saved draft to check against; a restore passes the record it just received.
    saved: PreparationDraft | null = record,
    // The sample page's first row (#950).
    offset = 0,
    // Scroll the table to the step's column once the sample arrives: only
    // for an explicit step selection or an applied change, never for a
    // background refresh while a form is being typed in (#950).
    focus = false,
  ) {
    const sequence = ++request.current;
    const draft = saved ? { id: saved.id, version: saved.version } : undefined;
    setBusy("preview");
    setError(null);
    setNotice(null);
    try {
      const validation = validateAll
        ? await previewPreparation(workspaceId, next, draft, { offset })
        : null;
      const result = validation?.outputs[output]
        ? validation
        : await previewPreparation(
            workspaceId,
            preparationAt(next, output),
            draft,
            { offset },
          );
      if (sequence !== request.current) return;
      const table = result.outputs[output]!;
      setPreview({ ...table, warnings: result.warnings, step: output });
      setSelected(output);
      setPreviewState(canonicalJson(next));
      setPreviewStale(false);
      if (focus) setFocusRequest((count) => count + 1);
      // Only a check of every output proves the marked step is fixed.
      if (validateAll) setStepError(null);
    } catch (failure) {
      if (sequence === request.current) {
        const step = reportFailure(failure, next);
        const shown = preparationAt(next, output);
        if (
          step &&
          validateAll &&
          !shown.nodes.some((node) => node.id === step.nodeId)
        ) {
          // The failure is in another branch: this step still previews.
          try {
            const result = await previewPreparation(workspaceId, shown, draft, {
              offset,
            });
            if (sequence === request.current) {
              setPreview({
                ...result.outputs[output]!,
                warnings: result.warnings,
                step: output,
              });
              setSelected(output);
              setPreviewState(canonicalJson(next));
              setPreviewStale(false);
            }
          } catch {
            if (sequence === request.current) setPreviewStale(true);
          }
          // Keep the last valid sample, marked as out of date, so an open
          // step form and its columns stay usable (#629, #643).
        } else setPreviewStale(true);
      }
      throw failure;
    } finally {
      if (sequence === request.current) setBusy(null);
    }
  }
  return {
    preview,
    setPreview,
    previewState,
    setPreviewState,
    previewStale,
    setPreviewStale,
    stepError,
    setStepError,
    request,
    focusRequest,
    reportFailure,
    show,
  };
}
