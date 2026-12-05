"use client";
import { useEffect, useId, useState } from "react";
import {
  DATA_TYPES,
  DataProcessingError,
  parseDataFormula,
  formatDataFormula,
  type DataField,
  type PreparationNode,
  type PreparationGraph,
  type AggregateDefinition,
  type DataType,
  type FieldFormat,
  type InferredType,
  type TextReading,
} from "@netrics/domain";
import type { DataSource } from "@/lib/data-api";
import { previewData, previewPreparation } from "@/lib/data-api";
import {
  dataErrorKey,
  enteredValue,
  newDataId,
  preparationAt,
} from "@/lib/data-editing";
import {
  preparationInputNodes,
  suggestAppendColumnMapping,
  buildAppendStep,
  PreparationStepFailureShown,
  stepDraft,
  preparationKey,
} from "@/lib/preparation-editing";
import {
  resolveExpressionDraft,
  type ExpressionDraft,
} from "@/lib/expression-draft";
import { useLocale, useT } from "@/lib/i18n/client";
import {
  detectColumnTypes,
  detectedCasts,
  detectedReading,
  detectTypeSteps,
  type DetectedColumn,
} from "@/lib/type-detection";
import { ExpressionEditor } from "./expression-editor";
import { InferenceHint } from "./inference-hint";
import { AggregateFields, ColumnChecks, ColumnSelect } from "./fields";
import { FormatEditor } from "./format-editor";

/** Column types a format applies to (#959). */
const FORMAT_TYPES: ReadonlySet<DataType> = new Set([
  "integer",
  "number",
  "decimal",
]);

/** Types a text column can be read as (#958), in the type picker's order. */
const READ_TYPES = DATA_TYPES.filter(
  (type): type is InferredType => type !== "json",
);

const operations = [
  "select",
  "rename",
  "cast",
  "detect",
  "replace",
  "filter",
  "calculate",
  "deduplicate",
  "append",
  "join",
  "group",
  "format",
] as const;
export function StepForm({
  workspaceId,
  input,
  fields,
  sources,
  busy,
  graph,
  initial,
  draft,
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
  const [operation, setOperation] = useState<
    (typeof operations)[number] | "source"
  >(initial?.type ?? "calculate");
  const [fieldId, setFieldId] = useState(
    initial && "fieldId" in initial ? initial.fieldId : (fields[0]?.id ?? ""),
  );
  const [keys, setKeys] = useState(
    initial?.type === "select"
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
  const initialExpression =
    initial && "expression" in initial ? initial.expression : undefined;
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
  const castReadable =
    fields.find((field) => field.id === fieldId)?.type === "string" &&
    toType !== "string" &&
    toType !== "json";
  // "Detect column types" (#958): the input's text columns as its first
  // sample page reads them, and the type chosen for each.
  const [detected, setDetected] = useState<DetectedColumn[] | null>(null),
    [detectChoices, setDetectChoices] = useState<Record<string, InferredType>>(
      {},
    ),
    [loadingDetect, setLoadingDetect] = useState(false);
  const detectType = (column: DetectedColumn) =>
    detectChoices[column.field.id] ?? column.inference.type;
  // A value the chosen type does not read fails on apply, naming its
  // column, or becomes empty with "Use an empty value".
  const detectCasts = detectedCasts(detected ?? [], detectChoices, locale);
  const valueText = (value: unknown) =>
    value === null
      ? ""
      : typeof value === "object"
        ? JSON.stringify(value)
        : String(value);
  const [from, setFrom] = useState(
    initial?.type === "replace" ? valueText(initial.from) : "",
  );
  const [to, setTo] = useState(
    initial?.type === "replace" ? valueText(initial.to) : "",
  );
  const [fromNull, setFromNull] = useState(
      initial?.type === "replace" && initial.from === null,
    ),
    [toNull, setToNull] = useState(
      initial?.type === "replace" && initial.to === null,
    );
  const [format, setFormat] = useState<FieldFormat | null>(
    initial?.type === "format" ? initial.format : null,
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
  useEffect(() => {
    let alive = true;
    setOtherFields([]);
    setLoadingOther(false);
    if (!other || operation !== "join") return;
    setLoadingOther(true);
    const result =
      other.startsWith("step:") && graph
        ? previewPreparation(
            workspaceId,
            preparationAt(graph, other.slice(5)),
            draft,
          ).then((preview) => preview.outputs[other.slice(5)]!)
        : previewData(workspaceId, other.slice(8), draft);
    result
      .then((value) => {
        if (alive) {
          setOtherFields(value.fields);
          setJoinKeys((current) =>
            current.map((pair) => ({
              ...pair,
              right: pair.right || value.fields[0]?.id || "",
            })),
          );
        }
      })
      .catch((failure: unknown) => {
        if (alive) setError(t(`errors.${dataErrorKey(failure)}`));
      })
      .finally(() => {
        if (alive) setLoadingOther(false);
      });
    return () => {
      alive = false;
    };
  }, [workspaceId, other, operation, graph, t, draft?.id, draft?.version]);
  useEffect(() => {
    let alive = true;
    setLoadingDetect(false);
    if (operation !== "detect" || !graph) return;
    setLoadingDetect(true);
    previewPreparation(workspaceId, preparationAt(graph, input), draft)
      .then((preview) => {
        const table = preview.outputs[input];
        if (!alive || !table) return;
        const columns = detectColumnTypes(table.fields, table.rows, locale);
        setDetected(columns);
        setDetectChoices(
          Object.fromEntries(
            columns.map((column) => [column.field.id, column.inference.type]),
          ),
        );
      })
      .catch((failure: unknown) => {
        if (alive) setError(t(`errors.${dataErrorKey(failure)}`));
      })
      .finally(() => {
        if (alive) setLoadingDetect(false);
      });
    return () => {
      alive = false;
    };
  }, [
    operation,
    workspaceId,
    graph,
    input,
    locale,
    t,
    draft?.id,
    draft?.version,
  ]);
  const appendKey = JSON.stringify(appendInputs);
  useEffect(() => {
    let alive = true;
    setLoadingAppend(false);
    if (operation !== "append" || !matchColumns) return;
    const choices = JSON.parse(appendKey) as string[];
    setLoadingAppend(true);
    const load = async () => {
      const loaded: Record<string, DataField[]> = {};
      for (let offset = 0; offset < choices.length && alive; offset += 4) {
        await Promise.all(
          choices
            .slice(offset, offset + 4)
            .filter(Boolean)
            .map(async (choice) => {
              const value =
                choice.startsWith("step:") && graph
                  ? (
                      await previewPreparation(
                        workspaceId,
                        preparationAt(graph, choice.slice(5)),
                        draft,
                      )
                    ).outputs[choice.slice(5)]!
                  : await previewData(workspaceId, choice.slice(8), draft);
              loaded[choice] = value.fields;
            }),
        );
      }
      if (!alive) return;
      setAppendSchemas(loaded);
      setAppendTargets((current) => {
        if (current.length) return current;
        const first = choices[0],
          source = first ? (loaded[first] ?? []) : [];
        const mapping =
          initial?.type === "append" && first?.startsWith("step:")
            ? initial.columnMappings?.[first.slice(5)]
            : undefined;
        return mapping
          ? source.flatMap((field) =>
              mapping[field.id] ? [{ ...field, id: mapping[field.id]! }] : [],
            )
          : source;
      });
    };
    void load()
      .catch((failure: unknown) => {
        if (alive) setError(t(`errors.${dataErrorKey(failure)}`));
      })
      .finally(() => {
        if (alive) setLoadingAppend(false);
      });
    return () => {
      alive = false;
    };
  }, [
    operation,
    matchColumns,
    appendKey,
    workspaceId,
    graph,
    initial,
    t,
    draft?.id,
    draft?.version,
  ]);
  function mappingFor(choice: string): Record<string, string> {
    if (Object.hasOwn(appendMappings, choice)) return appendMappings[choice]!;
    const source = appendSchemas[choice] ?? [];
    // Existing inputs without a mapping keep append-by-ID semantics. Reopening
    // a partly mapped append must not infer new name joins for those inputs.
    if (
      initial?.type === "append" &&
      choice.startsWith("step:") &&
      initial.inputs.includes(choice.slice(5))
    )
      return Object.fromEntries(source.map((field) => [field.id, field.id]));
    return suggestAppendColumnMapping(appendTargets, source);
  }
  function inputOptions() {
    return (
      <>
        <option value="">{t("choose")}</option>
        {inputNodes.map((node, index) => (
          <option key={"step:" + node.id} value={"step:" + node.id}>
            {t("stepInput", { number: index + 1, name: nodeName(node) })}
          </option>
        ))}
        {sources.map((source) => (
          <option key={"dataset:" + source.id} value={"dataset:" + source.id}>
            {t("datasetInput", { name: source.name })}
          </option>
        ))}
      </>
    );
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
    <form className="data-step-form" onSubmit={(e) => void submit(e)}>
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
          <label className="field">
            {t("sourceName")}
            <select
              required
              value={sourceId}
              onChange={(event) => setSourceId(event.target.value)}
            >
              {sources.map((source) => (
                <option key={source.id} value={source.id}>
                  {source.name}
                </option>
              ))}
            </select>
          </label>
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
          <>
            <ColumnSelect
              label={t("field")}
              fields={fields.filter((field) => FORMAT_TYPES.has(field.type))}
              value={fieldId}
              onChange={(next) => {
                setFieldId(next);
                // Start from the format the column has.
                setFormat(
                  fields.find((field) => field.id === next)?.format ?? null,
                );
              }}
            />
            <FormatEditor
              key={fieldId}
              value={format}
              onChange={setFormat}
              hint={t("fieldFormat.formatHint")}
            />
          </>
        ) : null}
        {operation === "rename" ? (
          <div className="data-aggregations">
            {renames.map((rename, index) => (
              <div className="data-aggregation" key={index}>
                <ColumnSelect
                  label={t("field")}
                  fields={fields}
                  value={rename.fieldId}
                  onChange={(fieldId) =>
                    setRenames((list) =>
                      list.map((item, at) =>
                        at === index ? { ...item, fieldId } : item,
                      ),
                    )
                  }
                />
                <label className="field">
                  {t("newName")}
                  <input
                    required
                    maxLength={100}
                    value={rename.name}
                    onChange={(event) =>
                      setRenames((list) =>
                        list.map((item, at) =>
                          at === index
                            ? { ...item, name: event.target.value }
                            : item,
                        ),
                      )
                    }
                  />
                </label>
                {renames.length > 1 ? (
                  <button
                    type="button"
                    onClick={() =>
                      setRenames((list) => list.filter((_, at) => at !== index))
                    }
                  >
                    {t("remove")}
                  </button>
                ) : null}
              </div>
            ))}
            <button
              type="button"
              disabled={renames.length >= fields.length}
              onClick={() =>
                setRenames((list) => [
                  ...list,
                  {
                    fieldId:
                      fields.find(
                        (field) =>
                          !list.some((item) => item.fieldId === field.id),
                      )?.id ?? "",
                    name: "",
                  },
                ])
              }
            >
              {t("addRename")}
            </button>
          </div>
        ) : null}
        {operation === "calculate" ? (
          <div className="field">
            <label htmlFor={nameId}>{t("newName")}</label>
            <input
              id={nameId}
              required
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
        ) : null}
        {operation === "filter" || operation === "calculate" ? (
          <ExpressionEditor
            key={operation}
            label={t(
              operation === "filter" ? "builder.keepWhen" : "builder.newValue",
            )}
            target={operation === "filter" ? "condition" : "calculation"}
            fields={fields}
            initial={initialExpression}
            draft={expressionDraft}
            onDraftChange={(next) => {
              setExpressionDraft(next);
              setExpressionProblem(undefined);
            }}
            problem={expressionProblem}
          />
        ) : null}
        {operation === "cast" ? (
          <div className="data-form-grid">
            <label className="field">
              {t("type")}
              <select
                value={toType}
                onChange={(e) => setToType(e.target.value as DataType)}
              >
                {DATA_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {t(`types.${type}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              {t("onError")}
              <select
                value={onError}
                onChange={(e) => setOnError(e.target.value as typeof onError)}
              >
                <option value="reject">{t("reject")}</option>
                <option value="null">{t("useNull")}</option>
              </select>
            </label>
            {castReadable ? (
              <div className="field">
                <label className="check">
                  <input
                    type="checkbox"
                    checked={!!castRead}
                    onChange={(e) =>
                      setCastRead(
                        e.target.checked
                          ? {
                              decimalSeparator: locale === "de" ? "," : ".",
                              dateOrder: "dmy",
                            }
                          : null,
                      )
                    }
                  />
                  {t("readValues")}
                </label>
                <p className="help">{t("readValuesHint")}</p>
              </div>
            ) : null}
            {castReadable && castRead ? (
              <>
                <label className="field">
                  {t("decimalSeparator")}
                  <select
                    value={castRead.decimalSeparator ?? "."}
                    onChange={(e) =>
                      setCastRead({
                        ...castRead,
                        decimalSeparator: e.target.value as "." | ",",
                      })
                    }
                  >
                    <option value=".">{t("decimalPointOption")}</option>
                    <option value=",">{t("decimalCommaOption")}</option>
                  </select>
                </label>
                <label className="field">
                  {t("dateOrder")}
                  <select
                    value={castRead.dateOrder ?? "dmy"}
                    onChange={(e) =>
                      setCastRead({
                        ...castRead,
                        dateOrder: e.target.value as "dmy" | "mdy",
                      })
                    }
                  >
                    <option value="dmy">{t("dayFirstOption")}</option>
                    <option value="mdy">{t("monthFirstOption")}</option>
                  </select>
                </label>
              </>
            ) : null}
          </div>
        ) : null}
        {operation === "detect" ? (
          <div className="data-detect-types">
            <p className="help">{t("detectHint")}</p>
            {loadingDetect ? (
              <p role="status">{t("detectLoading")}</p>
            ) : detected && !detected.length ? (
              <p className="help">{t("detectNone")}</p>
            ) : detected ? (
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">{t("field")}</th>
                    <th scope="col">{t("type")}</th>
                  </tr>
                </thead>
                <tbody>
                  {detected.map((column) => {
                    const type = detectType(column);
                    const check =
                      type === column.inference.type || type === "string"
                        ? undefined
                        : detectedReading(column, type, locale);
                    return (
                      <tr key={column.field.id}>
                        <th scope="row">{column.field.name}</th>
                        <td>
                          <select
                            aria-label={column.field.name + " · " + t("type")}
                            value={type}
                            onChange={(e) =>
                              setDetectChoices((current) => ({
                                ...current,
                                [column.field.id]: e.target
                                  .value as InferredType,
                              }))
                            }
                          >
                            {READ_TYPES.map((option) => (
                              <option key={option} value={option}>
                                {t(`types.${option}`)}
                              </option>
                            ))}
                          </select>
                          <InferenceHint
                            inference={column.inference}
                            type={type}
                            reading={check?.ok ? check.reading : undefined}
                            assumed={check?.ok ? check.assumed : undefined}
                            failure={
                              check && !check.ok
                                ? { index: check.index, value: check.value }
                                : undefined
                            }
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : null}
            {detected?.length && !detectCasts.length ? (
              <p className="help">{t("detectNothing")}</p>
            ) : null}
            <label className="field">
              {t("onError")}
              <select
                value={onError}
                onChange={(e) => setOnError(e.target.value as typeof onError)}
              >
                <option value="reject">{t("reject")}</option>
                <option value="null">{t("useNull")}</option>
              </select>
            </label>
          </div>
        ) : null}
        {operation === "replace" ? (
          <div className="data-form-grid">
            {(["from", "to"] as const).map((side) => (
              <div className="field" key={side}>
                <label>
                  {t(side)}
                  <input
                    value={side === "from" ? from : to}
                    disabled={side === "from" ? fromNull : toNull}
                    onChange={(e) =>
                      side === "from"
                        ? setFrom(e.target.value)
                        : setTo(e.target.value)
                    }
                  />
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={side === "from" ? fromNull : toNull}
                    onChange={(e) =>
                      side === "from"
                        ? setFromNull(e.target.checked)
                        : setToNull(e.target.checked)
                    }
                  />
                  {t("nullValue")}
                </label>
              </div>
            ))}
          </div>
        ) : null}
        {operation === "deduplicate" ? (
          <label className="field">
            {t("keep")}
            <select
              value={keep}
              onChange={(e) => setKeep(e.target.value as typeof keep)}
            >
              <option value="first">{t("first")}</option>
              <option value="last">{t("last")}</option>
            </select>
          </label>
        ) : null}
        {operation === "append" ? (
          <div className="data-aggregations">
            {appendInputs.map((choice, index) => (
              <div className="data-aggregation" key={index}>
                <label className="field">
                  {t("appendInput", { number: index + 1 })}
                  <select
                    required
                    value={choice}
                    onChange={(event) =>
                      setAppendInputs((list) =>
                        list.map((item, at) =>
                          at === index ? event.target.value : item,
                        ),
                      )
                    }
                  >
                    {inputOptions()}
                  </select>
                </label>
                {appendInputs.length > 2 ? (
                  <button
                    type="button"
                    onClick={() =>
                      setAppendInputs((list) =>
                        list.filter((_, at) => at !== index),
                      )
                    }
                  >
                    {t("remove")}
                  </button>
                ) : null}
              </div>
            ))}
            <label className="check">
              <input
                type="checkbox"
                checked={matchColumns}
                onChange={(event) => setMatchColumns(event.target.checked)}
              />
              {t("matchAppendColumns")}
            </label>
            <p className="help">{t("appendMatchHint")}</p>
            {matchColumns ? (
              <div>
                {loadingAppend ? <p role="status">{t("loading")}</p> : null}
                {appendInputs.map((choice, index) => {
                  const source = appendSchemas[choice] ?? [],
                    mapping = mappingFor(choice);
                  return choice ? (
                    <fieldset
                      className="data-editor-fields"
                      key={index}
                      disabled={loadingAppend}
                    >
                      <legend>{t("appendInput", { number: index + 1 })}</legend>
                      {appendTargets.map((target) => {
                        const selected =
                          Object.entries(mapping).find(
                            ([, targetId]) => targetId === target.id,
                          )?.[0] ?? "";
                        return (
                          <label className="field" key={target.id}>
                            {target.name}
                            <select
                              value={selected}
                              onChange={(event) => {
                                const next = Object.fromEntries(
                                  Object.entries(mapping).filter(
                                    ([, targetId]) => targetId !== target.id,
                                  ),
                                );
                                if (event.target.value)
                                  next[event.target.value] = target.id;
                                setAppendMappings((current) => ({
                                  ...current,
                                  [choice]: next,
                                }));
                              }}
                            >
                              <option value="">{t("noMatchingColumn")}</option>
                              {source
                                .filter(
                                  (field) =>
                                    field.type === target.type ||
                                    field.id === selected,
                                )
                                .map((field) => (
                                  <option
                                    key={field.id}
                                    value={field.id}
                                    disabled={
                                      !!mapping[field.id] &&
                                      mapping[field.id] !== target.id
                                    }
                                  >
                                    {field.name}
                                  </option>
                                ))}
                            </select>
                          </label>
                        );
                      })}
                    </fieldset>
                  ) : null;
                })}
              </div>
            ) : null}
            <button
              type="button"
              disabled={appendInputs.length >= 20}
              onClick={() => setAppendInputs((list) => [...list, ""])}
            >
              {t("addInput")}
            </button>
          </div>
        ) : null}
        {operation === "join" ? (
          <>
            <label className="field" htmlFor={otherId}>
              {t("otherDataset")}
              <select
                id={otherId}
                required
                value={other}
                onChange={(event) => {
                  setOther(event.target.value);
                  setJoinKeys((current) =>
                    current.map((pair) => ({ ...pair, right: "" })),
                  );
                }}
              >
                {inputOptions()}
              </select>
            </label>
            <div className="data-aggregations">
              {joinKeys.map((pair, index) => (
                <div className="data-aggregation" key={index}>
                  <ColumnSelect
                    label={t("leftKey")}
                    fields={fields.filter((field) => field.type !== "json")}
                    value={pair.left}
                    onChange={(left) =>
                      setJoinKeys((list) =>
                        list.map((item, at) =>
                          at === index ? { ...item, left } : item,
                        ),
                      )
                    }
                  />
                  <ColumnSelect
                    label={t("rightKey")}
                    fields={otherFields.filter((field) => {
                      const left = fields.find(
                        (field) => field.id === pair.left,
                      );
                      return (
                        field.type !== "json" &&
                        (!left || field.type === left.type)
                      );
                    })}
                    value={pair.right}
                    onChange={(right) =>
                      setJoinKeys((list) =>
                        list.map((item, at) =>
                          at === index ? { ...item, right } : item,
                        ),
                      )
                    }
                    disabled={loadingOther}
                  />
                  {joinKeys.length > 1 ? (
                    <button
                      type="button"
                      onClick={() =>
                        setJoinKeys((list) =>
                          list.filter((_, at) => at !== index),
                        )
                      }
                    >
                      {t("remove")}
                    </button>
                  ) : null}
                </div>
              ))}
              <button
                type="button"
                disabled={joinKeys.length >= 10}
                onClick={() =>
                  setJoinKeys((list) => [...list, { left: "", right: "" }])
                }
              >
                {t("addJoinKey")}
              </button>
            </div>
            <label className="field">
              {t("mergedNamePrefix")}
              <input
                maxLength={100}
                value={namePrefix}
                onChange={(event) => setNamePrefix(event.target.value)}
              />
            </label>
            <div className="data-form-grid">
              <label className="field">
                {t("joinMode")}
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value as typeof mode)}
                >
                  <option value="left">{t("leftJoin")}</option>
                  <option value="inner">{t("innerJoin")}</option>
                </select>
              </label>
              <label className="field">
                {t("cardinality")}
                <select
                  value={cardinality}
                  onChange={(e) =>
                    setCardinality(e.target.value as typeof cardinality)
                  }
                >
                  <option value="many_to_one">{t("manyToOne")}</option>
                  <option value="one_to_one">{t("oneToOne")}</option>
                </select>
              </label>
            </div>
            <p className="page-meta">{t("joinHint")}</p>
          </>
        ) : null}
        {operation === "group" ? (
          <div className="data-aggregations">
            {aggregates.map((aggregate, index) => (
              <div className="data-aggregation" key={aggregate.id}>
                <AggregateFields
                  fields={fields}
                  value={aggregate}
                  onChange={(next) =>
                    setAggregates((list) =>
                      list.map((a) => (a.id === aggregate.id ? next : a)),
                    )
                  }
                />
                <label className="field">
                  {t("aggregateFilter")}
                  <textarea
                    rows={2}
                    maxLength={10000}
                    value={aggregateFilters[aggregate.id] ?? ""}
                    onChange={(event) =>
                      setAggregateFilters((current) => ({
                        ...current,
                        [aggregate.id]: event.target.value,
                      }))
                    }
                    placeholder={t("formulaPlaceholder")}
                  />
                </label>
                {index ? (
                  <button
                    type="button"
                    onClick={() =>
                      setAggregates((list) =>
                        list.filter((a) => a.id !== aggregate.id),
                      )
                    }
                  >
                    {t("remove")}
                  </button>
                ) : null}
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                setAggregates((list) => [
                  ...list,
                  { id: newDataId(), name: t("count"), op: "count" },
                ])
              }
            >
              {t("addAggregate")}
            </button>
          </div>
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
