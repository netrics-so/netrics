import {
  attributeDataError,
  compileRowExpression,
  compareDataValues,
  dataFail,
  deferRounding,
  exactDecimal,
  ProcessingBudget,
  PROCESSING_LIMITS,
  roundedOnce,
  roundingMark,
  useDeferredRounding,
  validateDataValue,
  DataProcessingError,
  type DataCell,
  type DataExpression,
  type DataField,
  type DataRow,
  type DataType,
} from "./data-expression.js";
import type { FieldFormat } from "./field-format.js";
import {
  readText,
  type InferredType,
  type TextReading,
} from "./type-inference.js";

export interface DataProvenance {
  datasetId: string;
  generationId: string;
}
export interface DataTable {
  fields: DataField[];
  rows: DataRow[];
  provenance?: DataProvenance[];
  expiresAt?: string;
  aggregated?: boolean;
  /** Declared inputs that have never completed an import; distinct from empty data. */
  pendingSources?: string[];
}
export type AggregateOperation =
  | "sum"
  | "count"
  | "distinct_count"
  | "avg"
  | "min"
  | "max"
  | "last"
  | "any"
  | "all";
export interface AggregateDefinition {
  id: string;
  name: string;
  op: AggregateOperation;
  fieldId?: string;
  orderBy?: string;
  filter?: DataExpression;
}
export type PreparationNode = { id: string } & (
  | { type: "source"; datasetId: string }
  | { type: "select"; input: string; fields: string[] }
  | { type: "rename"; input: string; names: Record<string, string> }
  | { type: "filter"; input: string; expression: DataExpression }
  | {
      type: "calculate";
      input: string;
      fieldId: string;
      name: string;
      expression: DataExpression;
    }
  | {
      type: "cast";
      input: string;
      fieldId: string;
      to: DataType;
      onError: "reject" | "null";
      /**
       * Read text as written by people (#958): decimal commas, thousands
       * separators, yes/no words, dates like 01.02.2026, times without a
       * zone. Without it a cast accepts the canonical forms only.
       */
      read?: TextReading;
    }
  | {
      type: "replace";
      input: string;
      fieldId: string;
      from: unknown;
      to: unknown;
    }
  | {
      type: "deduplicate";
      input: string;
      keys: string[];
      keep: "first" | "last";
    }
  | {
      type: "append";
      inputs: string[];
      /** Explicitly project/align source columns; omitted inputs keep their IDs. */
      columnMappings?: Record<string, Record<string, string>>;
    }
  | {
      type: "join";
      left: string;
      right: string;
      keys: Array<{ left: string; right: string }>;
      mode: "inner" | "left";
      cardinality: "many_to_one" | "one_to_one";
      rightPrefix: string;
      rightNamePrefix?: string;
    }
  | {
      type: "group";
      input: string;
      keys: string[];
      aggregates: AggregateDefinition[];
    }
  | {
      /**
       * Presentation only (#959): sets a numeric field's format, or clears
       * it (null). Values, types and units stay as they are.
       */
      type: "format";
      input: string;
      fieldId: string;
      format: FieldFormat | null;
    }
);
export interface PreparationGraph {
  version: 1;
  nodes: PreparationNode[];
  outputs: string[];
}

/** Field types a format applies to (#959). */
export const FORMAT_FIELD_TYPES: ReadonlySet<DataType> = new Set([
  "integer",
  "number",
  "decimal",
]);
const FORMAT_TYPES = FORMAT_FIELD_TYPES;

/** Whether two formats say the same, both none included. */
function sameFormat(
  a: FieldFormat | undefined,
  b: FieldFormat | undefined,
): boolean {
  if (!a || !b) return a === b;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].every(
    (key) =>
      (a as Record<string, unknown>)[key] ===
      (b as Record<string, unknown>)[key],
  );
}

/**
 * The format of a grouped field (#959, ADR 0032 §8): a sum, average,
 * minimum, maximum or last value reads as its field; a count is a count;
 * any and all are yes or no.
 */
export function aggregateFormat(
  op: AggregateOperation,
  format: FieldFormat | undefined,
): FieldFormat | undefined {
  if (op === "count" || op === "distinct_count") return { kind: "count" };
  if (op === "any" || op === "all" || !format) return undefined;
  return { ...format };
}

/**
 * Whether `field`'s currency field is the companion a calculation or an
 * aggregate made for it (`<id>.currency`). Since #1024 an amount with a
 * currency field always has a unit, so a calculation that lost its
 * currency before keeps it now; a stored select or append written before
 * does not name the new companion, so it goes with its amount implicitly.
 */
function madeCompanion(field: DataField): string | undefined {
  const currency = field.currencyField;
  return currency !== undefined &&
    (currency === field.id + ".currency" ||
      currency === field.id.slice(0, 90) + ".currency")
    ? currency
    : undefined;
}

/**
 * Whether an expression holds a quotient whose typing changed (#1024): an
 * amount whose currency is decided per row divided by an amount of the
 * same unit without a currency of its own. Engine 6 gave it a per-row
 * currency (and a calculated column a companion); engine 7 cancels the
 * units and gives it none.
 */
export function legacyCurrencyQuotient(
  expression: unknown,
  fields: readonly DataField[],
): boolean {
  if (!expression || typeof expression !== "object") return false;
  const e = expression as { kind?: string; fn?: string; args?: unknown[] };
  if (e.kind !== "call" || !Array.isArray(e.args)) return false;
  return (
    legacyQuotientAt(e, fields) ||
    e.args.some((arg) => legacyCurrencyQuotient(arg, fields))
  );
}

/** Whether this call itself is such a quotient (not one in an operand). */
function legacyQuotientAt(
  e: { fn?: string; args?: unknown[] },
  fields: readonly DataField[],
): boolean {
  if (e.fn === "divide" && Array.isArray(e.args) && e.args.length === 2) {
    try {
      const a = compileRowExpression(
        e.args[0] as DataExpression,
        fields,
      ).result;
      const b = compileRowExpression(
        e.args[1] as DataExpression,
        fields,
      ).result;
      if (
        a.currencyPerRow &&
        a.unit !== undefined &&
        a.unit === b.unit &&
        !(b.currencyField || b.currency || b.currencyPerRow)
      )
        return true;
    } catch {
      // Not compilable: not this case.
    }
  }
  return false;
}

/** Operations whose result keeps an operand's currency (engine 6 too). */
const CURRENCY_KEEPING = new Set([
  "add",
  "subtract",
  "multiply",
  "divide",
  "negate",
  "abs",
  "round",
]);

/**
 * Whether an expression's value had a currency under engine 6 that it has
 * no longer (#1024): a legacy quotient, a field of `lost`, or arithmetic,
 * IF or COALESCE over one. A boolean, text, count or cast of one never had
 * a currency.
 */
function carriesLostCurrency(
  expression: unknown,
  lost: ReadonlySet<string>,
  fields: readonly DataField[] | undefined,
): boolean {
  if (!expression || typeof expression !== "object") return false;
  const e = expression as {
    kind?: string;
    fieldId?: unknown;
    fn?: string;
    args?: unknown[];
  };
  if (e.kind === "field")
    return typeof e.fieldId === "string" && lost.has(e.fieldId);
  if (e.kind !== "call" || !Array.isArray(e.args)) return false;
  if (fields !== undefined && legacyQuotientAt(e, fields)) return true;
  const carries = (arg: unknown) => carriesLostCurrency(arg, lost, fields);
  if (CURRENCY_KEEPING.has(e.fn ?? "")) return e.args.some(carries);
  if (e.fn === "if") return e.args.slice(1).some(carries);
  if (e.fn === "coalesce") return e.args.some(carries);
  return false;
}

/**
 * Per table of an execution: the fields calculated in this graph (or
 * carried from one) that engine 6 gave a made companion and engine 7 does
 * not (#1024): a legacy quotient, a calculation over one, an aggregate of
 * one. Only their `<id>.currency` may be missing from a stored reference.
 */
const LOST_COMPANIONS = new WeakMap<DataTable, ReadonlySet<string>>();

function lostCompanions(
  node: PreparationNode,
  output: DataTable,
  tableOf: (id: string) => DataTable | undefined,
): Set<string> {
  const lost = new Set<string>();
  const has = (id: string) => output.fields.some((f) => f.id === id);
  const lostIn = (id: string) => {
    const table = tableOf(id);
    return (table && LOST_COMPANIONS.get(table)) ?? new Set<string>();
  };
  const carry = (input: string, map: (id: string) => string | undefined) => {
    for (const id of lostIn(input)) {
      const to = map(id);
      if (to !== undefined && has(to)) lost.add(to);
    }
  };
  if (node.type === "source") return lost;
  if (node.type === "join") {
    carry(node.left, (id) => id);
    carry(node.right, (id) => node.rightPrefix + id);
  } else if (node.type === "append") {
    for (const input of node.inputs) {
      const mapping =
        node.columnMappings && Object.hasOwn(node.columnMappings, input)
          ? node.columnMappings[input]
          : undefined;
      carry(input, (id) => (mapping ? mapping[id] : id));
    }
  } else {
    const before = lostIn(node.input);
    carry(node.input, (id) => id);
    if (node.type === "calculate") {
      const input = tableOf(node.input);
      const field = output.fields.find((f) => f.id === node.fieldId);
      lost.delete(node.fieldId);
      // Only a numeric result that kept the currency under engine 6.
      if (
        field &&
        field.currencyField === undefined &&
        ["integer", "number", "decimal"].includes(field.type) &&
        carriesLostCurrency(node.expression, before, input?.fields)
      )
        lost.add(node.fieldId);
    } else if (node.type === "group")
      for (const aggregate of node.aggregates)
        if (
          aggregate.fieldId !== undefined &&
          before.has(aggregate.fieldId) &&
          // A count, distinct count, any or all never had a currency.
          !["count", "distinct_count", "any", "all"].includes(aggregate.op)
        )
          lost.add(aggregate.id);
  }
  return lost;
}

/**
 * Whether `id` names the made companion of a field of `table` that no
 * longer has one because the upgrade removed it (#1024): the field is a
 * calculation of this graph whose typing no longer gives it one. Any other
 * missing field, a raw source column's above all, still fails.
 */
function removedCompanion(table: Pick<DataTable, "fields">, id: string) {
  const lost = LOST_COMPANIONS.get(table as DataTable);
  return (
    !!lost &&
    id.endsWith(".currency") &&
    !table.fields.some((f) => f.id === id) &&
    table.fields.some(
      (f) =>
        lost.has(f.id) &&
        (f.id + ".currency" === id || f.id.slice(0, 90) + ".currency" === id) &&
        f.currencyField !== id,
    )
  );
}

/**
 * `ids` (a select's fields, a group's keys) as a stored node reads them
 * since #1024: the made companion of each amount among them right after
 * it, unless already named, and without a companion the upgrade removed.
 */
export function withMadeCompanions(
  table: Pick<DataTable, "fields">,
  stored: readonly string[],
): string[] {
  const ids = stored.filter((id) => !removedCompanion(table, id));
  return ids.flatMap((id) => {
    const field = table.fields.find((f) => f.id === id);
    const companion = field && madeCompanion(field);
    return companion &&
      !ids.includes(companion) &&
      table.fields.some((f) => f.id === companion)
      ? [id, companion]
      : [id];
  });
}

/**
 * An append input's column mapping with the made companion of each mapped
 * amount mapped next to it (`<target>.currency`), unless already mapped
 * (#1024): the effective mapping execution and field references share.
 */
export function effectiveColumnMapping(
  table: Pick<DataTable, "fields">,
  stored: Readonly<Record<string, string>>,
): Record<string, string> {
  // A companion the upgrade removed maps to nothing.
  const mapping = Object.fromEntries(
    Object.entries(stored).filter(([id]) => !removedCompanion(table, id)),
  );
  const effective = { ...mapping };
  for (const [sourceId, targetId] of Object.entries(mapping)) {
    const field = table.fields.find((f) => f.id === sourceId);
    const companion = field && madeCompanion(field);
    if (
      companion &&
      !Object.hasOwn(effective, companion) &&
      table.fields.some((f) => f.id === companion)
    )
      effective[companion] = targetId.slice(0, 90) + ".currency";
  }
  return effective;
}

export function assertDataFields(fields: readonly DataField[]): void {
  if (
    !fields.length ||
    fields.length > PROCESSING_LIMITS.fields ||
    new Set(fields.map((f) => f.id)).size !== fields.length
  )
    dataFail("data_schema_invalid");
  for (const field of fields) {
    if (
      !/^[a-z][a-z0-9_.-]{0,99}$/.test(field.id) ||
      ["constructor", "prototype", "__proto__"].includes(field.id) ||
      !field.name ||
      field.name.length > 100
    )
      dataFail("data_field_invalid");
    if (
      field.currencyField &&
      !fields.some((f) => f.id === field.currencyField && f.type === "string")
    )
      dataFail("data_currency_field_missing");
    // A currency field makes an amount money; its unit (currency,
    // currency_minor) is what arithmetic keeps the currency through (#1024).
    if (field.currencyField && !field.unit)
      dataFail("data_currency_unit_required", field.id);
  }
}
export function validateDataTable(
  table: DataTable,
  budget = new ProcessingBudget(),
): void {
  assertDataFields(table.fields);
  if (table.rows.length > budget.maxRows) dataFail("data_row_limit");
  let bytes = 0;
  for (const row of table.rows) {
    budget.tick();
    if (Object.keys(row).length !== table.fields.length)
      dataFail("data_row_schema_mismatch");
    for (const field of table.fields) {
      budget.tick();
      if (!Object.hasOwn(row, field.id))
        dataFail("data_field_missing", field.id);
      validateDataValue(field.type, row[field.id], field.nullable);
    }
    bytes += new TextEncoder().encode(JSON.stringify(row)).length;
    if (bytes > budget.maxOutputBytes) dataFail("data_output_limit");
  }
}
export function dataKey(
  fields: readonly DataField[],
  row: DataRow,
  keys: readonly string[],
): string {
  return JSON.stringify(
    keys.map((id) => {
      const field = fields.find((f) => f.id === id);
      if (!field) dataFail("data_field_not_found", id);
      const value = row[id];
      if (value === null) return [id, null];
      if (field.type === "json") dataFail("data_json_key_unsupported", id);
      if (field.type === "decimal")
        return [id, exactDecimal("add", String(value), "0")];
      if (field.type === "timestamp")
        return [
          id,
          String(value).replace(
            /(?:\.([0-9]+))?Z$/,
            (_m, f: string | undefined) => "." + (f ?? "").padEnd(9, "0") + "Z",
          ),
        ];
      return [id, value];
    }),
  );
}
/** A field as dataset schemas classify it (ADR 0026 §1). */
type Classified = DataField & { classification?: string };
const CLASSIFICATIONS = ["public", "internal", "personal"];

/**
 * The more restrictive of two fields' classifications (personal over
 * internal over public), or undefined when neither has a known one.
 */
export function mostRestrictiveClassification(
  a: DataField,
  b: DataField,
): string | undefined {
  const [first, second] = [a, b].map((field) =>
    CLASSIFICATIONS.indexOf((field as Classified).classification ?? ""),
  ) as [number, number];
  const rank = Math.max(first, second);
  return rank < 0 ? undefined : CLASSIFICATIONS[rank];
}
function fieldOf(table: DataTable, id: string): DataField {
  const field = table.fields.find((f) => f.id === id);
  if (!field) return dataFail("data_field_not_found", id);
  return field;
}
function keysValid(table: DataTable, keys: string[]) {
  if (!keys.length || new Set(keys).size !== keys.length)
    dataFail("data_keys_invalid");
  keys.forEach((key) => {
    if (fieldOf(table, key).type === "json")
      dataFail("data_json_key_unsupported", key);
  });
}
function sourceContext(
  tables: DataTable[],
): Pick<
  DataTable,
  "provenance" | "expiresAt" | "aggregated" | "pendingSources"
> {
  const refs = new Map<string, DataProvenance>();
  let expiry: string | undefined;
  for (const table of tables) {
    for (const p of table.provenance ?? [])
      refs.set(p.datasetId + ":" + p.generationId, p);
    if (
      table.expiresAt &&
      (!expiry || compareDataValues("timestamp", table.expiresAt, expiry) < 0)
    )
      expiry = table.expiresAt;
  }
  return {
    provenance: [...refs.values()],
    aggregated: tables.some((table) => table.aggregated),
    ...(tables.some((table) => table.pendingSources?.length)
      ? {
          pendingSources: [
            ...new Set(tables.flatMap((table) => table.pendingSources ?? [])),
          ],
        }
      : {}),
    ...(expiry ? { expiresAt: expiry } : {}),
  };
}
/**
 * Whether an aggregate operation can read a column of this type: numbers for
 * sum and average, true/false for any and all, and no JSON except for count.
 * The same rules `aggregateData` enforces, for pickers that offer columns.
 */
export function aggregateAcceptsField(
  op: AggregateOperation,
  type: DataType,
): boolean {
  if (type === "json") return op === "count";
  if (op === "sum" || op === "avg")
    return type === "integer" || type === "number" || type === "decimal";
  if (op === "any" || op === "all") return type === "boolean";
  return true;
}
export function aggregateData(
  table: DataTable,
  definition: AggregateDefinition,
  budget = new ProcessingBudget(),
): DataCell & { partial?: true } {
  const field = definition.fieldId
    ? fieldOf(table, definition.fieldId)
    : undefined;
  if (definition.op !== "count" && !field) dataFail("aggregate_field_required");
  if (
    ["sum", "avg"].includes(definition.op) &&
    field &&
    !["integer", "number", "decimal"].includes(field.type)
  )
    dataFail("aggregate_numeric_required");
  if (["any", "all"].includes(definition.op) && field?.type !== "boolean")
    dataFail("aggregate_boolean_required");
  if (field?.type === "json" && definition.op !== "count")
    dataFail("aggregate_json_unsupported");
  const filter = definition.filter
    ? compileRowExpression(definition.filter, table.fields)
    : undefined;
  if (filter && filter.result.type !== "boolean")
    dataFail("data_filter_boolean_required");
  const rows = filter
    ? table.rows.filter((row) => {
        budget.tick();
        return filter.evaluate(row, budget).value === true;
      })
    : table.rows;
  const nonNull = field ? rows.filter((row) => row[field.id] !== null) : rows;
  const values = field ? nonNull.map((row) => row[field.id]) : [];
  let type: DataType = field?.type ?? "integer",
    value: unknown = null,
    lastRow: DataRow | undefined,
    // An average whose only rounding is its quotient at 18 places (#680).
    quotientRounded = false;
  budget.tick(rows.length + 1);
  if (field)
    for (const row of rows)
      validateDataValue(field.type, row[field.id], field.nullable);
  switch (definition.op) {
    case "count":
      value = field ? nonNull.length : rows.length;
      type = "integer";
      break;
    case "distinct_count":
      value = new Set(
        nonNull.map((row) => dataKey(table.fields, row, [field!.id])),
      ).size;
      type = "integer";
      break;
    case "sum":
    case "avg": {
      if (field?.type === "number") {
        type = "number";
        value = values.length
          ? values.reduce<number>((total, v) => total + (v as number), 0)
          : null;
        if (definition.op === "avg" && values.length)
          value = (value as number) / values.length;
      } else {
        type = "decimal";
        const start = budget.decimalRoundings;
        let total = "0";
        for (const v of values)
          total = exactDecimal("add", total, String(v), budget)!;
        const summed = budget.decimalRoundings;
        value = values.length
          ? definition.op === "avg"
            ? exactDecimal("divide", total, String(values.length), budget)
            : total
          : null;
        quotientRounded =
          summed === start && budget.decimalRoundings === summed + 1;
      }
      break;
    }
    case "min":
    case "max":
      for (const v of values)
        if (
          value === null ||
          (definition.op === "min"
            ? compareDataValues(type, v, value) < 0
            : compareDataValues(type, v, value) > 0)
        )
          value = v;
      break;
    case "last": {
      if (!definition.orderBy) dataFail("aggregate_order_required");
      const order = fieldOf(table, definition.orderBy);
      if (!["date", "timestamp"].includes(order.type))
        dataFail("aggregate_order_time_required");
      for (const row of rows) {
        const at = row[order.id];
        if (at === null) continue;
        const comparison = lastRow
          ? compareDataValues(order.type, at, lastRow[order.id])
          : 1;
        if (comparison > 0) {
          lastRow = row;
          value = row[field!.id];
        } else if (
          comparison === 0 &&
          (dataKey(table.fields, row, [field!.id]) !==
            dataKey(table.fields, lastRow!, [field!.id]) ||
            (field?.currencyField &&
              row[field.currencyField] !== lastRow![field.currencyField]))
        )
          dataFail("aggregate_latest_ambiguous");
      }
      break;
    }
    case "any":
      type = "boolean";
      value = values.includes(true)
        ? true
        : rows.length === 0 || rows.some((row) => row[field!.id] === null)
          ? null
          : false;
      break;
    case "all":
      type = "boolean";
      value = values.includes(false)
        ? false
        : rows.length === 0 || rows.some((row) => row[field!.id] === null)
          ? null
          : true;
      break;
    default:
      dataFail("aggregate_operation_unknown");
  }
  const preservesUnit = !["count", "distinct_count", "any", "all"].includes(
    definition.op,
  );
  let currency: string | undefined;
  if (field?.currencyField && preservesUnit) {
    const selected =
      definition.op === "last"
        ? lastRow && value !== null
          ? [lastRow]
          : []
        : nonNull;
    const currencies = new Set(
      selected.map((row) => row[field.currencyField!]),
    );
    if (currencies.size > 1) dataFail("aggregate_currency_mixed");
    const c = [...currencies][0];
    if (c !== undefined && (typeof c !== "string" || !/^[A-Z]{3}$/.test(c)))
      dataFail("data_currency_invalid");
    currency = c as string | undefined;
  }
  const waiting = !!table.pendingSources?.length;
  if (waiting) {
    budget.warnings.add("data_source_pending");
    if (
      !rows.length ||
      (definition.op === "any" && value !== true) ||
      (definition.op === "all" && value !== false)
    )
      value = null;
  }
  validateDataValue(type, value, true);
  const missing =
    value !== null &&
    ["sum", "avg", "min", "max"].includes(definition.op) &&
    nonNull.length < rows.length;
  if (missing) budget.warnings.add("aggregate_missing_inputs");
  const partial = value !== null && (missing || waiting);
  const cell = {
    value,
    type,
    ...(preservesUnit && field?.unit ? { unit: field.unit } : {}),
    ...(preservesUnit && currency ? { currency } : {}),
    ...(partial ? { partial: true as const } : {}),
  };
  if (quotientRounded) roundedOnce(budget, cell);
  return cell;
}

/** Failures of a type change on one value; "Use an empty value" turns them into null. */
export const CAST_FAILURE_CODES: ReadonlySet<string> = new Set([
  "data_cast_invalid",
  "decimal_invalid",
  "data_boolean_invalid",
  "data_date_invalid",
  "data_timestamp_invalid",
  "data_integer_invalid",
  "data_number_invalid",
  "data_string_required",
]);

/** Examples a cast step keeps of the texts it rejected (#1182). */
export const REJECTED_EXAMPLES = 5;
/** UTF-16 units an example keeps; a longer text is cut and ends in "…". */
export const REJECTED_EXAMPLE_LENGTH = 120;
/**
 * The rows one cast step rejected (stored empty, "Use an empty value"):
 * how many, and the first different texts it could not read, shortened.
 * The caller's own data: shown to them, never logged.
 */
export interface RejectedRows {
  rows: number;
  examples: string[];
}
function rejectStep(
  steps: Record<string, RejectedRows>,
  nodeId: string,
  value: unknown,
) {
  const step = (steps[nodeId] ??= { rows: 0, examples: [] });
  step.rows++;
  if (step.examples.length >= REJECTED_EXAMPLES) return;
  const text =
    typeof value === "string"
      ? value
      : (JSON.stringify(value) ?? String(value));
  if (!step.examples.includes(shortened(text)))
    step.examples.push(shortened(text));
}
/**
 * `text` within REJECTED_EXAMPLE_LENGTH UTF-16 units, the unit the
 * contract's limit counts (string length): a longer text is cut before a
 * whole character (never inside a surrogate pair) and ends in "…".
 */
function shortened(text: string): string {
  if (text.length <= REJECTED_EXAMPLE_LENGTH) return text;
  let cut = "";
  for (const character of text) {
    if (cut.length + character.length > REJECTED_EXAMPLE_LENGTH - 1) break;
    cut += character;
  }
  return cut + "…";
}

export function executePreparation(
  graph: PreparationGraph,
  sources: ReadonlyMap<string, DataTable>,
  budget = new ProcessingBudget(),
  onNode?: (node: PreparationNode, output: DataTable) => void,
) {
  if (
    graph.version !== 1 ||
    !graph.nodes.length ||
    graph.nodes.length > PROCESSING_LIMITS.steps ||
    !graph.outputs.length ||
    graph.outputs.length > 20
  )
    dataFail("preparation_graph_invalid");
  const nodes = new Map<string, PreparationNode>();
  for (const node of graph.nodes) {
    if (nodes.has(node.id))
      dataFail("preparation_node_duplicate", undefined, node.id);
    nodes.set(node.id, node);
  }
  const done = new Map<string, DataTable>(),
    visiting = new Set<string>();
  let rejectedRows = 0;
  /** Each cast step's own rejected rows, with the first texts (#1182). */
  const rejectedBySteps: Record<string, RejectedRows> = {};
  /**
   * Columns of a step's output whose values are group averages with their
   * one rounding deferred (#759): each value is at most half a unit in the
   * 18th place off the exact average. A later step that reads such a value
   * warns, unless a ROUND discards the lost digits; a step that only passes
   * the column on keeps the deferral; an output that keeps the column
   * warns. Keys are the deferral tokens of `budget.deferredRoundings`.
   */
  const deferred = new Map<DataTable, Map<string, object>>();
  const deferredOf = (table: DataTable) => new Map(deferred.get(table) ?? []);
  /** The columns are read as they are: their deferred rounding warns now. */
  const pay = (columns: Map<string, object>, ids?: readonly string[]) => {
    for (const [id, token] of [...columns])
      if (!ids || ids.includes(id)) {
        useDeferredRounding(budget, token);
        columns.delete(id);
      }
  };
  const execute = (id: string): DataTable => {
    const cached = done.get(id);
    if (cached) return cached;
    const node = nodes.get(id);
    if (!node) return dataFail("preparation_input_not_found");
    if (visiting.has(id)) dataFail("preparation_cycle");
    // A missing or cyclic input above is attributed by the consumer's wrapper.
    try {
      return executeNode(id, node);
    } catch (error) {
      throw attributeDataError(error, id);
    }
  };
  const executeNode = (id: string, node: PreparationNode): DataTable => {
    visiting.add(id);
    budget.tick();
    let output: DataTable;
    let carried = new Map<string, object>();
    if (node.type === "source") {
      const source = sources.get(node.datasetId);
      if (!source) return dataFail("preparation_source_not_found");
      output = {
        ...source,
        fields: source.fields.map((f) => ({ ...f })),
        rows: source.rows.map((row) => ({ ...row })),
      };
    } else if (node.type === "append") {
      if (node.inputs.length < 2 || node.inputs.length > 20)
        dataFail("preparation_append_inputs_invalid");
      // Reading one input twice silently doubles its rows.
      if (new Set(node.inputs).size !== node.inputs.length)
        dataFail("preparation_append_inputs_duplicate");
      if (
        Object.keys(node.columnMappings ?? {}).some(
          (id) => !node.inputs.includes(id),
        )
      )
        dataFail("preparation_append_mapping_input_invalid");
      const inputs = node.inputs.map((id) => {
          const input = execute(id);
          pay(deferredOf(input));
          if (!node.columnMappings || !Object.hasOwn(node.columnMappings, id))
            return input;
          // A made companion follows its amount (#1024).
          const mapping = effectiveColumnMapping(
            input,
            node.columnMappings[id]!,
          );
          const entries = Object.entries(mapping),
            fields = entries.map(([sourceId, targetId]) => {
              budget.tick();
              const field = fieldOf(input, sourceId);
              if (
                field.currencyField &&
                !Object.hasOwn(mapping, field.currencyField)
              )
                dataFail("preparation_currency_field_required");
              return {
                ...field,
                id: targetId,
                ...(field.currencyField
                  ? { currencyField: mapping[field.currencyField]! }
                  : {}),
              };
            });
          assertDataFields(fields);
          return {
            ...input,
            fields,
            rows: input.rows.map((row) => {
              budget.tick(entries.length);
              return Object.fromEntries(
                entries.map(([sourceId, targetId]) => [
                  targetId,
                  row[sourceId],
                ]),
              );
            }),
          };
        }),
        fields = new Map<string, DataField>();
      for (const input of inputs)
        for (const field of input.fields) {
          const previous = fields.get(field.id);
          if (
            previous &&
            (previous.type !== field.type ||
              previous.unit !== field.unit ||
              previous.currencyField !== field.currencyField)
          )
            dataFail("preparation_append_schema_mismatch");
          const merged: DataField = {
            ...(previous ?? field),
            nullable: field.nullable || previous?.nullable === true,
          };
          // Roles and formats never fail an append: a disagreement drops them.
          if (previous && previous.role !== field.role) delete merged.role;
          // The most restrictive classification of the appended fields
          // (#948 review): a column personal in any input is personal.
          if (previous) {
            const classification = mostRestrictiveClassification(
              previous,
              field,
            );
            if (classification)
              (merged as Classified).classification = classification;
          }
          if (previous && !sameFormat(previous.format, field.format))
            delete merged.format;
          fields.set(field.id, merged);
        }
      for (const field of fields.values())
        if (
          inputs.some((input) => !input.fields.some((f) => f.id === field.id))
        )
          field.nullable = true;
      output = {
        fields: [...fields.values()],
        rows: inputs.flatMap((t) =>
          t.rows.map((row) =>
            Object.fromEntries(
              [...fields.keys()].map((id) => [id, row[id] ?? null]),
            ),
          ),
        ),
        ...sourceContext(inputs),
      };
    } else if (node.type === "join") {
      const left = execute(node.left),
        right = execute(node.right);
      pay(deferredOf(left));
      pay(deferredOf(right));
      if (!node.keys.length || node.keys.length > 10 || !node.rightPrefix)
        dataFail("preparation_join_keys_invalid");
      const leftKeys = node.keys.map((k) => k.left),
        rightKeys = node.keys.map((k) => k.right);
      keysValid(left, leftKeys);
      keysValid(right, rightKeys);
      node.keys.forEach((pair) => {
        const a = fieldOf(left, pair.left),
          b = fieldOf(right, pair.right);
        if (a.type !== b.type || a.unit !== b.unit)
          dataFail("preparation_join_type_mismatch");
      });
      const index = new Map<string, DataRow>();
      // Normalize key field IDs positionally; source field names need not match.
      const key = (table: DataTable, row: DataRow, keys: string[]) =>
        JSON.stringify(
          keys.map((k) => JSON.parse(dataKey(table.fields, row, [k]))[0][1]),
        );
      for (const row of right.rows) {
        budget.tick();
        if (rightKeys.some((k) => row[k] === null)) continue;
        const k = key(right, row, rightKeys);
        if (index.has(k)) dataFail("preparation_join_cardinality_violation");
        index.set(k, row);
      }
      const seenLeft = new Set<string>();
      const rightFields = right.fields.map((f) => ({
        ...f,
        id: node.rightPrefix + f.id,
        name: node.rightNamePrefix
          ? (node.rightNamePrefix + f.name).slice(0, 100)
          : f.name,
        nullable: node.mode === "left" || f.nullable,
        ...(f.currencyField
          ? { currencyField: node.rightPrefix + f.currencyField }
          : {}),
      }));
      output = {
        fields: [...left.fields, ...rightFields],
        rows: [],
        ...sourceContext([left, right]),
      };
      assertDataFields(output.fields);
      for (const row of left.rows) {
        budget.tick();
        const hasNull = leftKeys.some((k) => row[k] === null),
          k = key(left, row, leftKeys);
        if (!hasNull && node.cardinality === "one_to_one" && seenLeft.has(k))
          dataFail("preparation_join_cardinality_violation");
        seenLeft.add(k);
        const match = hasNull ? undefined : index.get(k);
        if (!match && node.mode === "inner") continue;
        const joined = { ...row };
        right.fields.forEach((f) => {
          joined[node.rightPrefix + f.id] = match?.[f.id] ?? null;
        });
        output.rows.push(joined);
      }
    } else {
      const input = execute(node.input);
      carried = deferredOf(input);
      const from = Object.fromEntries(carried);
      output = {
        ...input,
        fields: input.fields.map((f) => ({ ...f })),
        rows: input.rows.map((row) => ({ ...row })),
      };
      if (node.type === "select") {
        // A made companion follows its amount (#1024), next to it.
        const selected = withMadeCompanions(input, node.fields);
        keysValid(input, selected);
        output.fields = selected.map((id) => ({ ...fieldOf(input, id) }));
        for (const f of output.fields)
          if (f.currencyField && !selected.includes(f.currencyField))
            dataFail("preparation_currency_field_required");
        output.rows = input.rows.map((row) =>
          Object.fromEntries(selected.map((id) => [id, row[id]])),
        );
        for (const id of [...carried.keys()])
          if (!selected.includes(id)) carried.delete(id);
      } else if (node.type === "rename") {
        for (const [id, name] of Object.entries(node.names)) {
          fieldOf(input, id);
          if (!name || name.length > 100) dataFail("data_field_invalid");
          output.fields.find((f) => f.id === id)!.name = name;
        }
      } else if (node.type === "filter") {
        const filter = compileRowExpression(node.expression, input.fields);
        if (filter.result.type !== "boolean")
          dataFail("data_filter_boolean_required");
        output.rows = input.rows
          .filter((row) => filter.evaluate(row, budget, from).value === true)
          .map((row) => ({ ...row }));
      } else if (node.type === "calculate") {
        if (input.fields.some((f) => f.id === node.fieldId))
          dataFail("preparation_field_exists");
        const expression = compileRowExpression(node.expression, input.fields);
        const currencyId =
          expression.result.currencyField ||
          expression.result.currency ||
          expression.result.currencyPerRow
            ? node.fieldId.slice(0, 90) + ".currency"
            : undefined;
        const field: DataField = {
          id: node.fieldId,
          name: node.name,
          type: expression.result.type,
          nullable: expression.result.nullable,
          ...(expression.result.unit ? { unit: expression.result.unit } : {}),
          ...(currencyId ? { currencyField: currencyId } : {}),
        };
        output.fields.push(field);
        if (currencyId)
          output.fields.push({
            id: currencyId,
            name: node.name.slice(0, 91) + " currency",
            type: "string",
            nullable: true,
          });
        output.rows = input.rows.map((row) => {
          const result = expression.evaluate(row, budget, from);
          return {
            ...row,
            [node.fieldId]: result.value,
            ...(currencyId ? { [currencyId]: result.currency ?? null } : {}),
          };
        });
      } else if (node.type === "cast") {
        const original = fieldOf(input, node.fieldId);
        const expression = compileRowExpression(
          {
            kind: "call",
            fn: ("to_" + node.to) as "to_string",
            args: [{ kind: "field", fieldId: node.fieldId }],
          },
          input.fields,
        );
        // An exact widening of an amount in major units keeps its value
        // and currency: a legacy integer amount (#1024: its unit is filled
        // in now) cast to a decimal, as published before.
        const widening =
          original.unit === "currency" &&
          original.type === "integer" &&
          node.to === "decimal" &&
          !node.read;
        if (original.unit && !widening)
          dataFail("preparation_unit_cast_requires_calculation");
        // A reading (#958) is for text read as another type only.
        const read = node.read;
        if (
          read &&
          (original.type !== "string" ||
            node.to === "string" ||
            node.to === "json")
        )
          dataFail("preparation_cast_read_invalid", node.fieldId);
        // Reading the value pays its deferred rounding; the result is new.
        carried.delete(node.fieldId);
        // A cast field is a new value: it keeps no presentation role or format.
        output.fields = output.fields.map((f) => {
          if (f.id !== node.fieldId) return f;
          const { role: _role, format: _format, ...rest } = f;
          return {
            ...rest,
            type: node.to,
            // Read text that is empty has no value (#958).
            nullable: f.nullable || node.onError === "null" || !!read,
          };
        });
        const readValue = (row: DataRow) => {
          budget.tick();
          const text = row[node.fieldId];
          if (text === null || (typeof text === "string" && !text.trim()))
            return null;
          const result = readText(
            text as string,
            node.to as InferredType,
            read,
          );
          if (!result.ok) dataFail("data_cast_invalid", node.fieldId);
          return result.value;
        };
        output.rows = input.rows.map((row) => {
          try {
            return {
              ...row,
              [node.fieldId]: read
                ? readValue(row)
                : expression.evaluate(row, budget, from).value,
            };
          } catch (error) {
            const conversion =
              error instanceof DataProcessingError &&
              CAST_FAILURE_CODES.has(error.code);
            // A value that does not convert names the column it is in (#643).
            if (conversion && node.onError !== "null")
              throw new DataProcessingError(
                error.code,
                error.fieldId ?? node.fieldId,
              );
            if (!conversion) throw error;
            rejectedRows++;
            rejectStep(rejectedBySteps, node.id, row[node.fieldId]);
            return { ...row, [node.fieldId]: null };
          }
        });
      } else if (node.type === "replace") {
        const field = fieldOf(input, node.fieldId);
        validateDataValue(field.type, node.from, true);
        validateDataValue(field.type, node.to, field.nullable);
        pay(carried, [field.id]);
        output.rows = input.rows.map((row) => {
          budget.tick();
          const value = row[field.id];
          const equal =
            value === null
              ? node.from === null
              : node.from !== null &&
                compareDataValues(field.type, value, node.from) === 0;
          return { ...row, [field.id]: equal ? node.to : value };
        });
      } else if (node.type === "deduplicate") {
        keysValid(input, node.keys);
        pay(carried, node.keys);
        const unique = new Map<string, DataRow>();
        for (const row of input.rows) {
          budget.tick();
          const key = dataKey(input.fields, row, node.keys);
          if (node.keep === "last" || !unique.has(key))
            unique.set(key, { ...row });
        }
        rejectedRows += input.rows.length - unique.size;
        output.rows = [...unique.values()];
      } else if (node.type === "group") {
        // A key amount groups with its made companion (#1024): equal
        // amounts in two currencies are two groups.
        const keys = withMadeCompanions(input, node.keys);
        if (keys.length) keysValid(input, keys);
        if (!node.aggregates.length || node.aggregates.length > 50)
          dataFail("preparation_aggregate_limit");
        // Grouping reads its input; only its own averages are deferred.
        pay(carried);
        const groups = new Map<string, DataRow[]>();
        if (!keys.length) groups.set("[]", []);
        for (const row of input.rows) {
          budget.tick();
          const key = dataKey(input.fields, row, keys);
          const group = groups.get(key) ?? [];
          group.push(row);
          groups.set(key, group);
        }
        output = {
          fields: keys.map((k) => ({ ...fieldOf(input, k) })),
          rows: [],
          ...sourceContext([input]),
          aggregated: true,
        };
        const resultTypes = node.aggregates.map((a) =>
          aggregateData({ ...input, rows: [] }, a, budget),
        );
        node.aggregates.forEach((a, index) => {
          const cell = resultTypes[index]!;
          const field = a.fieldId ? fieldOf(input, a.fieldId) : undefined;
          const money =
            field?.currencyField &&
            !["count", "distinct_count", "any", "all"].includes(a.op);
          const format = aggregateFormat(a.op, field?.format);
          output.fields.push({
            id: a.id,
            name: a.name,
            type: cell.type,
            nullable: true,
            ...(cell.unit ? { unit: cell.unit } : {}),
            ...(money ? { currencyField: a.id + ".currency" } : {}),
            ...(format ? { format } : {}),
          });
          if (money)
            output.fields.push({
              id: a.id + ".currency",
              name: a.name + " currency",
              type: "string",
              nullable: true,
            });
        });
        assertDataFields(output.fields);
        for (const rows of groups.values()) {
          const result: DataRow = Object.fromEntries(
            keys.map((k) => [k, rows[0]![k]]),
          );
          node.aggregates.forEach((a) => {
            const mark = roundingMark(budget);
            const cell = aggregateData({ ...input, rows }, a, budget);
            // An average rounded once from its exact sum (#759).
            if (a.op === "avg") {
              const token = carried.get(a.id) ?? {};
              deferRounding(budget, mark, cell, token);
              if (budget.deferredRoundings.has(token)) carried.set(a.id, token);
            }
            result[a.id] = cell.value;
            if (output.fields.some((f) => f.id === a.id + ".currency"))
              result[a.id + ".currency"] = cell.currency ?? null;
          });
          output.rows.push(result);
        }
      } else if (node.type === "format") {
        const field = fieldOf(input, node.fieldId);
        if (node.format !== null && !FORMAT_TYPES.has(field.type))
          dataFail("preparation_format_type_invalid");
        output.fields = output.fields.map((f) => {
          if (f.id !== node.fieldId) return f;
          const { format: _format, ...rest } = f;
          return node.format ? { ...rest, format: { ...node.format } } : rest;
        });
      } else return dataFail("preparation_operation_unknown");
    }
    validateDataTable(output, budget);
    LOST_COMPANIONS.set(
      output,
      lostCompanions(node, output, (input) => done.get(input)),
    );
    visiting.delete(id);
    done.set(id, output);
    if (carried.size) deferred.set(output, carried);
    onNode?.(node, output);
    return output;
  };
  for (const node of graph.nodes) execute(node.id);
  const outputs = Object.fromEntries(
    graph.outputs.map((id) => [id, execute(id)]),
  );
  // An output keeps the rounded averages as they are.
  for (const table of Object.values(outputs)) pay(deferredOf(table));
  return {
    outputs,
    operations: budget.operations,
    warnings: [...budget.warnings],
    rejectedRows,
    rejectedBySteps,
  };
}
