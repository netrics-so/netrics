"use client";
import { useEffect, useId, useState } from "react";
import {
  DataProcessingError,
  parseDataFormula,
  formatDataFormula,
  type DataField,
  type PreparationNode,
  type PreparationGraph,
} from "@netrics/domain";
import type { DataSource } from "@/lib/data-api";
import { dataErrorKey, enteredValue, newDataId } from "@/lib/data-editing";
import {
  preparationInputNodes,
  buildAppendStep,
  PreparationStepFailureShown,
  stepDraft,
  preparationKey,
} from "@/lib/preparation-editing";
import { resolveExpressionDraft } from "@/lib/expression-draft";
import { useLocale, useT } from "@/lib/i18n/client";
import { detectedCasts, detectTypeSteps } from "@/lib/type-detection";
import { ColumnChecks, ColumnSelect } from "../fields";
import {
  AppendStep,
  appendMapping,
  useAppendSchemas,
} from "./steps/append-step";
import { CastStep } from "./steps/cast-step";
import { DeduplicateStep } from "./steps/deduplicate-step";
import { DetectStep, useDetectedColumns } from "./steps/detect-step";
import { CalculationName, ExpressionStep } from "./steps/expression-step";
import { FORMAT_TYPES, FormatStep } from "./steps/format-step";
import { GroupStep } from "./steps/group-step";
import { renderInputOptions } from "./steps/input-options";
import { JoinStep, useJoinFields } from "./steps/join-step";
import { RenameStep } from "./steps/rename-step";
import { ReplaceStep } from "./steps/replace-step";
import { SourceStep } from "./steps/source-step";
import type { StepKind } from "./step-kinds";
import { operations, useStepFormState } from "./steps/step-state";

export function StepForm({
  workspaceId,
  input,
  fields,
  sources,
  busy,
  graph,
  initial,
  draft,
  kind,
  onApply,
  onCancel,
  onDraft,
}: {
  workspaceId: string;
  input: string;
  fields: DataField[];
  sources: DataSource[];
  busy: boolean;
  graph?: PreparationGraph;
  initial?: PreparationNode;
  draft?: { id: string; version: number };
  /** A new step's kind, as chosen from "Add a step". */
  kind?: StepKind;
  onApply: (nodes: PreparationNode[]) => Promise<void>;
  onCancel: () => void;
  /**
   * The step as the form stands, whenever it changes (#950): the nodes it
   * would apply, or null while it is incomplete or does not check here.
   */
  onDraft?: (nodes: PreparationNode[] | null) => void;
}) {
  const t = useT("data"),
    locale = useLocale(),
    opId = useId(),
    nameId = useId(),
    otherId = useId();
  const state = useStepFormState({ input, fields, initial, kind, t });
  const {
    operation,
    setOperation,
    fieldId,
    setFieldId,
    keys,
    setKeys,
    renames,
    name,
    expressionDraft,
    setExpressionDraft,
    setExpressionProblem,
    toType,
    onError,
    castRead,
    detected,
    detectChoices,
    loadingDetect,
    from,
    to,
    fromNull,
    toNull,
    format,
    setFormat,
    keep,
    sourceId,
    other,
    joinKeys,
    appendInputs,
    matchColumns,
    loadingAppend,
    mode,
    cardinality,
    namePrefix,
    aggregates,
    aggregateFilters,
    error,
    setError,
    loadingOther,
  } = state;
  const initialExpression =
    initial && "expression" in initial ? initial.expression : undefined;
  const castReadable =
    fields.find((field) => field.id === fieldId)?.type === "string" &&
    toType !== "string" &&
    toType !== "json";
  // A value the chosen type does not read fails on apply, naming its
  // column, or becomes empty with "Use an empty value".
  const detectCasts = detectedCasts(detected ?? [], detectChoices, locale);
  const inputNodes = graph
    ? preparationInputNodes(graph, initial?.id ?? "")
    : [];
  const nodeName = (node: PreparationNode) =>
    node.type === "source"
      ? (sources.find((source) => source.id === node.datasetId)?.name ??
        node.datasetId)
      : node.type === "calculate"
        ? node.name
        : t(node.type);
  useJoinFields({ state, workspaceId, graph, draft, t });
  useDetectedColumns({ state, workspaceId, graph, input, draft, locale, t });
  useAppendSchemas({ state, workspaceId, graph, initial, draft, t });
  function mappingFor(choice: string): Record<string, string> {
    return appendMapping(state, initial, choice);
  }
  function inputOptions() {
    return renderInputOptions({ inputNodes, nodeName, sources, t });
  }
  // IDs a new step keeps while its form is open, so every draft of it (and
  // the applied step) is the same step to the preview (#950).
  const [newIds] = useState(() => ({
    step: newDataId(),
    field: newDataId(),
    prefix: newDataId() + ".",
  }));
  /** The nodes the form describes; throws when they cannot be built. */
  function buildStep(): PreparationNode[] {
    const id = initial?.id ?? newIds.step;
    const added: PreparationNode[] = [];
    // A dataset chosen as an input becomes a source step, named after its
    // slot so the draft stays the same step while the form is open.
    const resolveInput = (choice: string, slot: string) => {
      if (
        choice.startsWith("step:") &&
        inputNodes.some((node) => node.id === choice.slice(5))
      )
        return choice.slice(5);
      if (
        !choice.startsWith("dataset:") ||
        !sources.some((source) => source.id === choice.slice(8))
      )
        throw new DataProcessingError("preparation_input_invalid");
      const source: PreparationNode = {
        id: `${newIds.step}.${slot}`,
        type: "source",
        datasetId: choice.slice(8),
      };
      added.push(source);
      return source.id;
    };
    if (operation === "detect") {
      const nodes = detectTypeSteps(id, input, detectCasts, onError);
      if (!nodes.length)
        throw new DataProcessingError("preparation_detect_empty");
      return nodes;
    }
    let node: PreparationNode;
    if (operation === "source")
      node = { id, type: "source", datasetId: sourceId };
    else if (operation === "select")
      node = { id, type: "select", input, fields: keys };
    else if (operation === "rename") {
      if (
        new Set(renames.map((rename) => rename.fieldId)).size !== renames.length
      )
        throw new DataProcessingError("preparation_rename_invalid");
      node = {
        id,
        type: "rename",
        input,
        names: Object.fromEntries(
          renames.map(({ fieldId, name }) => [fieldId, name.trim()]),
        ),
      };
    } else if (operation === "cast")
      node = {
        id,
        type: "cast",
        input,
        fieldId,
        to: toType,
        onError,
        ...(castRead && castReadable ? { read: castRead } : {}),
      };
    else if (operation === "replace") {
      const field = fields.find((field) => field.id === fieldId)!;
      node = {
        id,
        type: "replace",
        input,
        fieldId,
        from: fromNull ? null : enteredValue(field.type, from, false),
        to: toNull ? null : enteredValue(field.type, to, false),
      };
    } else if (operation === "filter" || operation === "calculate") {
      const expression = resolveExpressionDraft(
        expressionDraft,
        initialExpression,
        operation === "filter" ? "condition" : "calculation",
        fields,
      );
      // Applied unchanged, the step stays the stored object (same key
      // order), so the editor sees no change.
      const unchanged =
        expression === initialExpression &&
        (initial?.type === "filter" ||
          (initial?.type === "calculate" && initial.name === name.trim())) &&
        initial.input === input;
      node = unchanged
        ? initial
        : operation === "filter"
          ? { id, type: "filter", input, expression }
          : {
              id,
              type: "calculate",
              input,
              fieldId:
                initial?.type === "calculate" ? initial.fieldId : newIds.field,
              name: name.trim(),
              expression,
            };
    } else if (operation === "deduplicate")
      node = { id, type: "deduplicate", input, keys, keep };
    else if (operation === "format")
      node = { id, type: "format", input, fieldId, format };
    else if (operation === "group")
      node = {
        id,
        type: "group",
        input,
        keys,
        aggregates: aggregates.map((aggregate) => {
          const text = aggregateFilters[aggregate.id] ?? "";
          const original =
            initial?.type === "group"
              ? initial.aggregates.find((item) => item.id === aggregate.id)
              : undefined;
          const originalText = original?.filter
            ? formatDataFormula(original.filter, fields)
            : "";
          return {
            ...aggregate,
            filter:
              text === originalText
                ? original?.filter
                : text.trim()
                  ? parseDataFormula(text, fields)
                  : undefined,
          };
        }),
      };
    else if (operation === "append") {
      node = buildAppendStep(
        id,
        appendInputs.map((choice, index) => ({
          id: resolveInput(choice, `in${index}`),
          ...(matchColumns ? { mapping: mappingFor(choice) } : {}),
        })),
      );
    } else
      node = {
        id,
        type: "join",
        left: input,
        right: resolveInput(other, "right"),
        keys: joinKeys,
        mode,
        cardinality,
        rightPrefix:
          initial?.type === "join" ? initial.rightPrefix : newIds.prefix,
        ...(namePrefix ? { rightNamePrefix: namePrefix } : {}),
      };
    return [...added, node];
  }
  // The draft for the automatic preview: built like the applied step and
  // checked against the step contract, so a half-typed formula or an empty
  // name previews nothing instead of failing on the server.
  const draftNodes =
    onDraft &&
    !loadingOther &&
    !(operation === "detect" && loadingDetect) &&
    !(operation === "append" && matchColumns && loadingAppend)
      ? stepDraft(buildStep)
      : null;
  // The nodes go out as built: an append's column mappings keep their
  // order, which is the order of its columns (#950).
  const draftKey = draftNodes ? preparationKey(draftNodes) : null;
  useEffect(() => {
    onDraft?.(draftNodes);
    // Only a changed draft is reported (draftKey stands for draftNodes);
    // onDraft can change on every render.
  }, [draftKey]);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await onApply(buildStep());
    } catch (failure) {
      if (failure instanceof PreparationStepFailureShown) {
        // The step list shows it on the failed step; mark the column here.
        const { fieldId } = failure.location;
        setExpressionProblem(
          fieldId && (operation === "filter" || operation === "calculate")
            ? { code: "step_failed", fieldId }
            : undefined,
        );
        setError(null);
        return;
      }
      setExpressionProblem(
        failure instanceof DataProcessingError && failure.fieldId
          ? { code: failure.code, fieldId: failure.fieldId }
          : undefined,
      );
      setError(t(`errors.${dataErrorKey(failure)}`));
    }
  }
  return (
    <form className="data-step-form data-page" onSubmit={(e) => void submit(e)}>
      <fieldset disabled={busy} className="data-editor-fields">
        <div className="field">
          <label htmlFor={opId}>{t("operation")}</label>
          <select
            id={opId}
            value={operation}
            disabled={!!initial}
            onChange={(e) => {
              setOperation(e.target.value as typeof operation);
              setExpressionDraft(undefined);
              setExpressionProblem(undefined);
              setKeys(
                e.target.value === "group" ? [] : fields.map((f) => f.id),
              );
              if (e.target.value === "format") {
                const numeric = fields.find((field) =>
                  FORMAT_TYPES.has(field.type),
                );
                setFieldId(numeric?.id ?? "");
                setFormat(numeric?.format ?? null);
              }
              setError(null);
            }}
          >
            {(initial?.type === "source"
              ? ["source" as const]
              : operations
            ).map((op) => (
              <option key={op} value={op}>
                {t(op)}
              </option>
            ))}
          </select>
        </div>
        {["select", "deduplicate", "group"].includes(operation) ? (
          <ColumnChecks
            label={t(
              operation === "select"
                ? "columns"
                : operation === "group"
                  ? "groupKeys"
                  : "keys",
            )}
            fields={fields}
            value={keys}
            onChange={setKeys}
          />
        ) : null}
        {operation === "source" ? (
          <SourceStep state={state} sources={sources} t={t} />
        ) : null}
        {["cast", "replace"].includes(operation) ? (
          <ColumnSelect
            label={t("field")}
            fields={fields}
            value={fieldId}
            onChange={setFieldId}
          />
        ) : null}
        {operation === "format" ? (
          <FormatStep state={state} fields={fields} t={t} />
        ) : null}
        {operation === "rename" ? (
          <RenameStep state={state} fields={fields} t={t} />
        ) : null}
        {operation === "calculate" ? (
          <CalculationName state={state} nameId={nameId} t={t} />
        ) : null}
        {operation === "filter" || operation === "calculate" ? (
          <ExpressionStep
            state={state}
            fields={fields}
            initialExpression={initialExpression}
            t={t}
          />
        ) : null}
        {operation === "cast" ? (
          <CastStep
            state={state}
            castReadable={castReadable}
            locale={locale}
            t={t}
          />
        ) : null}
        {operation === "detect" ? (
          <DetectStep
            state={state}
            detectCasts={detectCasts}
            locale={locale}
            t={t}
          />
        ) : null}
        {operation === "replace" ? <ReplaceStep state={state} t={t} /> : null}
        {operation === "deduplicate" ? (
          <DeduplicateStep state={state} t={t} />
        ) : null}
        {operation === "append" ? (
          <AppendStep
            state={state}
            mappingFor={mappingFor}
            inputOptions={inputOptions}
            t={t}
          />
        ) : null}
        {operation === "join" ? (
          <JoinStep
            state={state}
            fields={fields}
            otherId={otherId}
            inputOptions={inputOptions}
            t={t}
          />
        ) : null}
        {operation === "group" ? (
          <GroupStep state={state} fields={fields} t={t} />
        ) : null}
        {error ? (
          <p role="alert" className="error">
            {error}
          </p>
        ) : null}
        <div className="data-form-actions">
          <button
            type="submit"
            className="primary"
            disabled={
              busy ||
              loadingOther ||
              (operation === "detect" &&
                (loadingDetect || !detectCasts.length)) ||
              (operation === "append" && matchColumns && loadingAppend)
            }
          >
            {t(
              busy ? "previewing" : initial ? "applyStepChanges" : "applyStep",
            )}
          </button>
          <button type="button" onClick={onCancel} disabled={busy}>
            {t("cancel")}
          </button>
        </div>
      </fieldset>
    </form>
  );
}
