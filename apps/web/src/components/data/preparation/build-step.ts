import {
  DataProcessingError,
  parseDataFormula,
  formatDataFormula,
  type DataField,
  type PreparationNode,
  type Locale,
} from "@netrics/domain";
import type { DataSource } from "@/lib/data-api";
import { buildAppendStep } from "@/lib/preparation-editing";
import { resolveExpressionDraft } from "@/lib/expression-draft";
import { detectedCasts, detectTypeSteps } from "@/lib/type-detection";
import { replaceValue } from "./step-validation";
import type { StepFormState } from "./steps/step-state";

/**
 * The nodes a step form describes; throws when they cannot be built. Pure:
 * the form's state and what the form knows about the graph go in, the
 * step's nodes (a dataset chosen as an input brings its source step) come
 * out.
 */
export function buildStep({
  state,
  input,
  fields,
  sources,
  initial,
  inputNodes,
  newIds,
  detectCasts,
  castReadable,
  initialExpression,
  locale,
  mappingFor,
}: {
  state: StepFormState;
  input: string;
  fields: DataField[];
  sources: DataSource[];
  initial: PreparationNode | undefined;
  inputNodes: PreparationNode[];
  /** IDs a new step keeps while its form is open (#950). */
  newIds: { step: string; field: string; prefix: string };
  detectCasts: ReturnType<typeof detectedCasts>;
  castReadable: boolean;
  initialExpression:
    Extract<PreparationNode, { expression: unknown }>["expression"] | undefined;
  locale: Locale;
  mappingFor: (choice: string) => Record<string, string>;
}): PreparationNode[] {
  const {
    operation,
    fieldId,
    keys,
    renames,
    name,
    expressionDraft,
    toType,
    onError,
    castRead,
    from,
    to,
    fromNull,
    toNull,
    format,
    keep,
    sourceId,
    other,
    joinKeys,
    appendInputs,
    matchColumns,
    mode,
    cardinality,
    namePrefix,
    aggregates,
    aggregateFilters,
  } = state;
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
      from: fromNull ? null : replaceValue(field.type, from, locale),
      to: toNull ? null : replaceValue(field.type, to, locale),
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
