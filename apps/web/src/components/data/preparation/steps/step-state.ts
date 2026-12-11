"use client";
import { useState } from "react";
import {
  formatDataFormula,
  type AggregateDefinition,
  type DataField,
  type DataType,
  type FieldFormat,
  type InferredType,
  type Locale,
  type PreparationNode,
  type TextReading,
} from "@netrics/domain";
import { newDataId } from "@/lib/data-editing";
import { literalInputText } from "@/lib/literal-input";
import type { ExpressionDraft } from "@/lib/expression-draft";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import type { DetectedColumn } from "@/lib/type-detection";
import type { operations } from "../step-kinds";
import { FORMAT_TYPES } from "./format-step";

export { operations } from "../step-kinds";

/**
 * A stored Replace value as its input shows it: a number of a number
 * column in the UI language's notation (de "3,5"), as the form reads it.
 */
const valueText = (
  value: unknown,
  type: DataType | undefined,
  locale: Locale,
) =>
  value === null
    ? ""
    : typeof value === "object"
      ? JSON.stringify(value)
      : type === "integer" || type === "number" || type === "decimal"
        ? // The inverse of the parser the form reads it with.
          literalInputText({ kind: "literal", type, value }, locale)
        : String(value);

/**
 * Everything the step form holds, for every step kind at once: switching
 * the operation keeps what was entered for the others.
 */
export function useStepFormState({
  input,
  fields,
  initial,
  kind = "calculate",
  locale,
  t,
}: {
  input: string;
  fields: DataField[];
  initial?: PreparationNode;
  /** A new step's kind, as chosen from "Add a step". */
  kind?: (typeof operations)[number];
  /** Numbers of a stored Replace show in its notation. */
  locale: Locale;
  t: WebTranslator<"data">;
}) {
  // A new format step starts on the first numeric column (as choosing
  // the kind in the form does).
  const numeric =
    !initial && kind === "format"
      ? fields.find((field) => FORMAT_TYPES.has(field.type))
      : undefined;
  const [operation, setOperation] = useState<
    (typeof operations)[number] | "source"
  >(initial?.type ?? kind);
  const [fieldId, setFieldId] = useState(
    initial && "fieldId" in initial
      ? initial.fieldId
      : !initial && kind === "format"
        ? (numeric?.id ?? "")
        : (fields[0]?.id ?? ""),
  );
  const [keys, setKeys] = useState(
    !initial && kind === "group"
      ? []
      : initial?.type === "select"
        ? initial.fields
        : initial && "keys" in initial && initial.type !== "join"
          ? initial.keys
          : fields.map((f) => f.id),
  );
  const [renames, setRenames] = useState<
    Array<{ fieldId: string; name: string }>
  >(() =>
    initial?.type === "rename"
      ? Object.entries(initial.names).map(([fieldId, name]) => ({
          fieldId,
          name,
        }))
      : [{ fieldId: fields[0]?.id ?? "", name: "" }],
  );
  const [name, setName] = useState(
    initial?.type === "calculate" ? initial.name : "",
  );
  /** Only an edited (or switched) draft is kept; undefined = as stored. */
  const [expressionDraft, setExpressionDraft] = useState<
    ExpressionDraft | undefined
  >();
  const [expressionProblem, setExpressionProblem] = useState<
    { code: string; fieldId?: string } | undefined
  >();
  const [toType, setToType] = useState<DataType>(
    initial?.type === "cast" ? initial.to : "decimal",
  );
  const [onError, setOnError] = useState<"reject" | "null">(
    initial?.type === "cast" ? initial.onError : "reject",
  );
  // How a cast reads text (#958); null casts canonical forms only.
  const [castRead, setCastRead] = useState<TextReading | null>(
    initial?.type === "cast" ? (initial.read ?? null) : null,
  );
  // "Detect column types" (#958): the input's text columns as its first
  // sample page reads them, and the type chosen for each.
  const [detected, setDetected] = useState<DetectedColumn[] | null>(null),
    [detectChoices, setDetectChoices] = useState<Record<string, InferredType>>(
      {},
    ),
    [loadingDetect, setLoadingDetect] = useState(false);
  const replaceType =
    initial?.type === "replace"
      ? fields.find((field) => field.id === initial.fieldId)?.type
      : undefined;
  const [from, setFrom] = useState(
    initial?.type === "replace"
      ? valueText(initial.from, replaceType, locale)
      : "",
  );
  const [to, setTo] = useState(
    initial?.type === "replace"
      ? valueText(initial.to, replaceType, locale)
      : "",
  );
  const [fromNull, setFromNull] = useState(
      initial?.type === "replace" && initial.from === null,
    ),
    [toNull, setToNull] = useState(
      initial?.type === "replace" && initial.to === null,
    );
  const [format, setFormat] = useState<FieldFormat | null>(
    initial?.type === "format" ? initial.format : (numeric?.format ?? null),
  );
  const [keep, setKeep] = useState<"first" | "last">(
    initial?.type === "deduplicate" ? initial.keep : "first",
  );
  const [sourceId, setSourceId] = useState(
    initial?.type === "source" ? initial.datasetId : "",
  );
  const [other, setOther] = useState(
    initial?.type === "join" ? "step:" + initial.right : "",
  );
  const [otherFields, setOtherFields] = useState<DataField[]>([]);
  const [joinKeys, setJoinKeys] = useState(
    initial?.type === "join"
      ? initial.keys
      : [{ left: fields[0]?.id ?? "", right: "" }],
  );
  const [appendInputs, setAppendInputs] = useState(
    initial?.type === "append"
      ? initial.inputs.map((id) => "step:" + id)
      : ["step:" + input, ""],
  );
  const [matchColumns, setMatchColumns] = useState(
    initial?.type === "append" && !!initial.columnMappings,
  );
  const [appendSchemas, setAppendSchemas] = useState<
    Record<string, DataField[]>
  >({});
  const [appendTargets, setAppendTargets] = useState<DataField[]>(fields);
  const [appendMappings, setAppendMappings] = useState<
    Record<string, Record<string, string>>
  >(() =>
    Object.fromEntries(
      initial?.type === "append"
        ? Object.entries(initial.columnMappings ?? {}).map(
            ([nodeId, mapping]) => ["step:" + nodeId, mapping],
          )
        : [],
    ),
  );
  const [loadingAppend, setLoadingAppend] = useState(false);
  const [mode, setMode] = useState<"left" | "inner">(
    initial?.type === "join" ? initial.mode : "left",
  );
  const [cardinality, setCardinality] = useState<"many_to_one" | "one_to_one">(
    initial?.type === "join" ? initial.cardinality : "many_to_one",
  );
  const [namePrefix, setNamePrefix] = useState(
    initial?.type === "join" ? (initial.rightNamePrefix ?? "") : "",
  );
  const [aggregates, setAggregates] = useState<AggregateDefinition[]>(
    initial?.type === "group"
      ? initial.aggregates
      : [{ id: newDataId(), name: t("count"), op: "count" }],
  );
  const [aggregateFilters, setAggregateFilters] = useState<
    Record<string, string>
  >(() =>
    Object.fromEntries(
      (initial?.type === "group" ? initial.aggregates : []).map((aggregate) => [
        aggregate.id,
        aggregate.filter ? formatDataFormula(aggregate.filter, fields) : "",
      ]),
    ),
  );
  const [error, setError] = useState<string | null>(null),
    [loadingOther, setLoadingOther] = useState(false);
  // What is wrong with a field, by its key ("name", "from", "input:1"…),
  // shown at the field (Field's error): set on apply, cleared on an edit.
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  return {
    operation,
    setOperation,
    fieldId,
    setFieldId,
    keys,
    setKeys,
    renames,
    setRenames,
    name,
    setName,
    expressionDraft,
    setExpressionDraft,
    expressionProblem,
    setExpressionProblem,
    toType,
    setToType,
    onError,
    setOnError,
    castRead,
    setCastRead,
    detected,
    setDetected,
    detectChoices,
    setDetectChoices,
    loadingDetect,
    setLoadingDetect,
    from,
    setFrom,
    to,
    setTo,
    fromNull,
    setFromNull,
    toNull,
    setToNull,
    format,
    setFormat,
    keep,
    setKeep,
    sourceId,
    setSourceId,
    other,
    setOther,
    otherFields,
    setOtherFields,
    joinKeys,
    setJoinKeys,
    appendInputs,
    setAppendInputs,
    matchColumns,
    setMatchColumns,
    appendSchemas,
    setAppendSchemas,
    appendTargets,
    setAppendTargets,
    appendMappings,
    setAppendMappings,
    loadingAppend,
    setLoadingAppend,
    mode,
    setMode,
    cardinality,
    setCardinality,
    namePrefix,
    setNamePrefix,
    aggregates,
    setAggregates,
    aggregateFilters,
    setAggregateFilters,
    error,
    setError,
    loadingOther,
    setLoadingOther,
    fieldErrors,
    setFieldErrors,
  };
}

export type StepFormState = ReturnType<typeof useStepFormState>;
