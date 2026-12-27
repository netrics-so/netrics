import { dataErrorCodeKey } from "./data-errors";
import {
  DataProcessingError,
  inferColumnType,
  readingFor,
  readText,
  validateDataValue,
  type ColumnInference,
  type Locale,
  type TextReading,
  type PreparationGraph,
  type PreparationNode,
  type DataField,
  type DataType,
} from "@netrics/domain";
import { MANUAL_KEY_ERROR_CODES } from "@netrics/contracts";
import { ApiError } from "./api";
import { ZodError } from "zod";
import { randomUuid } from "./uuid";

export const newDataId = () =>
  "f_" + randomUuid().replaceAll("-", "").slice(0, 16);
/** Keep only ancestors when previewing a step, so later draft errors cannot hide it. */
export function preparationAt(
  graph: PreparationGraph,
  output: string,
): PreparationGraph {
  const required = new Set<string>();
  const visit = (id: string) => {
    if (required.has(id)) return;
    required.add(id);
    const node = graph.nodes.find((n) => n.id === id);
    if (!node) return;
    if ("input" in node) visit(node.input);
    if (node.type === "join") {
      visit(node.left);
      visit(node.right);
    }
    if (node.type === "append") node.inputs.forEach(visit);
  };
  visit(output);
  return {
    version: 1,
    nodes: graph.nodes.filter((n) => required.has(n.id)),
    outputs: [output],
  };
}
export function appendPreparation(
  graph: PreparationGraph,
  nodes: PreparationNode[],
  output: string,
) {
  if (!nodes.length || !graph.outputs.includes(output))
    throw new DataProcessingError("preparation_output_invalid");
  let internal = newDataId();
  const ids = new Set([...graph.nodes, ...nodes].map((node) => node.id));
  while (ids.has(internal)) internal = newDataId();
  const remap = (node: PreparationNode): PreparationNode => {
    if ("input" in node)
      return { ...node, input: node.input === output ? internal : node.input };
    if (node.type === "join")
      return {
        ...node,
        left: node.left === output ? internal : node.left,
        right: node.right === output ? internal : node.right,
      };
    if (node.type === "append")
      return {
        ...node,
        inputs: node.inputs.map((id) => (id === output ? internal : id)),
        ...(node.columnMappings
          ? {
              columnMappings: Object.fromEntries(
                Object.entries(node.columnMappings).map(([id, fields]) => [
                  id === output ? internal : id,
                  fields,
                ]),
              ),
            }
          : {}),
      };
    return node;
  };
  // The output ID is part of a public prepared dataset identity. Keep it stable
  // while other branches continue consuming the stage they originally used.
  const existing = graph.nodes.map((node) => ({
    ...remap(node),
    id: node.id === output ? internal : node.id,
  }));
  const appended = nodes.map((node, index) => ({
    ...remap(node),
    id: index === nodes.length - 1 ? output : node.id,
  }));
  return {
    ...graph,
    nodes: [...existing, ...appended],
  };
}
export function dataErrorKey(error: unknown) {
  if (error instanceof ZodError) return "invalid";
  const code =
    error instanceof ApiError || error instanceof DataProcessingError
      ? error.code
      : "";
  return dataErrorCodeKey(code);
}
/**
 * A manual table's key the API refused (#1170): an empty key value
 * (`data_key_invalid`) or one two rows share (`data_key_not_unique`), with
 * the key field and the shared value. Null for every other error; those
 * read through dataErrorKey, as the previous web app reads these too.
 */
export function manualKeyRefusal(
  error: unknown,
):
  | { kind: "empty"; fieldId: string }
  | { kind: "shared"; fieldId: string; value: string }
  | null {
  if (!(error instanceof ApiError) || !error.details.fieldId) return null;
  const { fieldId, value } = error.details;
  if (error.code === MANUAL_KEY_ERROR_CODES.invalid)
    return { kind: "empty", fieldId };
  if (error.code === MANUAL_KEY_ERROR_CODES.notUnique && value !== undefined)
    return { kind: "shared", fieldId, value };
  return null;
}
export interface DataErrorLocation {
  nodeId?: string;
  fieldId?: string;
}
/** The preparation step and column a data error names; only the keys that are set. */
export function dataErrorLocation(error: unknown): DataErrorLocation {
  const source =
    error instanceof ApiError
      ? error.details
      : error instanceof DataProcessingError
        ? error
        : {};
  return {
    ...(source.nodeId ? { nodeId: source.nodeId } : {}),
    ...(source.fieldId ? { fieldId: source.fieldId } : {}),
  };
}
export function enteredValue(
  type: DataType,
  text: string,
  nullable: boolean,
): unknown {
  if (text === "" && nullable) return null;
  if (type === "integer" || type === "number") {
    if (!text.trim()) throw new DataProcessingError("data_number_invalid");
    const number = Number(text);
    if (
      !Number.isFinite(number) ||
      (type === "integer" && !Number.isSafeInteger(number))
    )
      throw new DataProcessingError("data_number_invalid");
    return number;
  }
  if (type === "boolean") {
    if (/^true$/i.test(text)) return true;
    if (/^false$/i.test(text)) return false;
    throw new DataProcessingError("data_boolean_invalid");
  }
  if (type === "json") {
    try {
      return JSON.parse(text);
    } catch {
      throw new DataProcessingError("data_json_invalid");
    }
  }
  return text;
}
/**
 * CSV/TSV parser preserving text and exact decimal representations. The
 * fields' `column_N` ids are the columns' positions, not ids to store: the
 * reference editor gives a pasted table's fields their ids (#1206).
 */
export function parseEnteredTable(text: string): {
  fields: DataField[];
  rows: string[][];
} {
  const input = text.replace(/^\uFEFF/, "");
  const firstLine = input.split(/\r?\n/, 1)[0] ?? "";
  let inHeaderQuote = false;
  const separators: Record<string, number> = { "\t": 0, ",": 0, ";": 0 };
  for (let i = 0; i < firstLine.length; i++) {
    const char = firstLine[i]!;
    if (char === '"') {
      if (inHeaderQuote && firstLine[i + 1] === '"') i++;
      else inHeaderQuote = !inHeaderQuote;
    } else if (!inHeaderQuote && Object.hasOwn(separators, char))
      separators[char]!++;
  }
  const separator = Object.keys(separators).sort(
    (a, b) => separators[b]! - separators[a]!,
  )[0]!;
  const records: string[][] = [];
  let row: string[] = [],
    value = "",
    quoted = false,
    closedQuote = false;
  for (let i = 0; i < input.length; i++) {
    const char = input[i]!;
    if (char === '"') {
      if (quoted && input[i + 1] === '"') {
        value += '"';
        i++;
      } else if (quoted) {
        quoted = false;
        closedQuote = true;
      } else if (!value.length && !closedQuote) quoted = true;
      else throw new DataProcessingError("table_invalid");
    } else if (!quoted && char === separator) {
      row.push(value);
      value = "";
      closedQuote = false;
    } else if (!quoted && (char === "\n" || char === "\r")) {
      if (char === "\r" && input[i + 1] === "\n") i++;
      row.push(value);
      if (row.some((v) => v !== "")) records.push(row);
      row = [];
      value = "";
      closedQuote = false;
    } else {
      if (closedQuote) throw new DataProcessingError("table_invalid");
      value += char;
    }
  }
  if (quoted) throw new DataProcessingError("table_invalid");
  row.push(value);
  if (row.some((v) => v !== "")) records.push(row);
  const [headers, ...rows] = records;
  if (
    !headers?.length ||
    !rows.length ||
    headers.some((h) => !h.trim() || h.length > 100) ||
    new Set(headers.map((name) => name.trim().toLowerCase())).size !==
      headers.length ||
    rows.some((r) => r.length !== headers.length)
  )
    throw new DataProcessingError("table_invalid");
  return {
    fields: headers.map((name, index) => ({
      id: "column_" + index,
      name: name.trim(),
      type: "string",
      nullable: index !== 0,
    })),
    rows,
  };
}

/**
 * A pasted column's cells for `type` (#958). `raw` is each row's pasted
 * text, or null where there is none (an edited or added cell; its cell is
 * undefined: the caller keeps it). The values are read with the reading
 * that fits them (the language's first) or, when some do not read, the
 * reading that reads the most; every value it reads is converted and only
 * the others stay as pasted, the first of them named. Text cells keep the
 * quoting that tells a leading quote from a quoted value.
 */
export function importedColumnCells(
  raw: readonly (string | null)[],
  type: DataType,
  locale: Locale,
): {
  cells: (string | undefined)[];
  reading?: TextReading;
  assumed?: boolean;
  failure?: { index: number; value: string };
} {
  if (type === "string")
    return {
      cells: raw.map((cell) =>
        cell === null
          ? undefined
          : cell.startsWith('"')
            ? JSON.stringify(cell)
            : cell,
      ),
    };
  if (type === "json")
    return { cells: raw.map((cell) => (cell === null ? undefined : cell)) };
  const result = readingFor(
    raw.map((cell) => cell ?? ""),
    type,
    locale,
  );
  const cells = raw.map((cell) => {
    if (cell === null) return undefined;
    if (!cell.trim()) return "";
    const read = readText(cell, type, result.reading);
    return read.ok ? referenceCellText(type, read.value) : cell;
  });
  return result.ok
    ? { cells, reading: result.reading, assumed: result.assumed }
    : {
        cells,
        reading: result.reading,
        failure: { index: result.index, value: result.value },
      };
}
/**
 * The first cell of a typed column that will not save (#958): the cells
 * hold the stored form of a value (1234.5, 2026-02-01, true), so a cell
 * that does not read as that stays as pasted or was typed wrong. Recomputed
 * from the cells as they are, so an edited or removed row clears it.
 */
export function cellProblem(
  type: DataType,
  cells: readonly string[],
): { index: number; value: string } | undefined {
  if (type === "string" || type === "json") return undefined;
  const saves = (cell: string) => {
    try {
      validateDataValue(type, referenceCellValue(type, cell, true), true);
      return true;
    } catch {
      return false;
    }
  };
  const index = cells.findIndex((cell) => cell.trim() !== "" && !saves(cell));
  return index < 0 ? undefined : { index, value: cells[index]! };
}
/** Each pasted column's inferred type and cells (#958). */
export function inferEnteredTable(
  table: { fields: DataField[]; rows: string[][] },
  locale: Locale,
): {
  fields: DataField[];
  rows: string[][];
  inferences: ColumnInference[];
} {
  const columns = table.fields.map((_, index) =>
    table.rows.map((row) => row[index] ?? ""),
  );
  const inferences = columns.map((column) => inferColumnType(column, locale));
  const cells = columns.map(
    (column, index) =>
      importedColumnCells(column, inferences[index]!.type, locale).cells,
  );
  return {
    fields: table.fields.map((field, index) => ({
      ...field,
      type: inferences[index]!.type,
    })),
    rows: table.rows.map((_, row) => cells.map((column) => column[row]!)),
    inferences,
  };
}

/** Preserve empty text, null, exact decimals and quoted text while editing cells. */
export function referenceCellText(
  type: import("@netrics/domain").DataType,
  value: unknown,
): string {
  if (value === null) return "";
  if (type === "json") return JSON.stringify(value);
  if (type === "string" && (value === "" || String(value).startsWith('"')))
    return JSON.stringify(value);
  return String(value);
}
export function referenceCellValue(
  type: import("@netrics/domain").DataType,
  text: string,
  nullable: boolean,
): unknown {
  if (type === "string" && text.startsWith('"')) {
    try {
      const value: unknown = JSON.parse(text);
      if (typeof value === "string") return value;
    } catch {
      /* Unquoted source text is also valid text. */
    }
  }
  return enteredValue(type, text, nullable);
}

/** Batch size bounds transport, never the total number of editable records. */
export function* referenceRecordPages<
  T extends { values: Record<string, unknown> },
>(records: readonly T[]): Generator<T[]> {
  let page: T[] = [],
    bytes = 0;
  for (const record of records) {
    const size = new TextEncoder().encode(JSON.stringify(record)).length;
    if (page.length && (page.length >= 1000 || bytes + size > 512 * 1024)) {
      yield page;
      page = [];
      bytes = 0;
    }
    page.push(record);
    bytes += size;
  }
  if (page.length || !records.length) yield page;
}

/** The sources a preparation graph reads, in order, as a signature. */
export function graphSources(graph: Pick<PreparationGraph, "nodes">): string {
  return JSON.stringify(
    graph.nodes.flatMap((node) =>
      node.type === "source" ? [node.datasetId] : [],
    ),
  );
}
/**
 * Whether an editor marks "Unpublished changes" (#632, #697). The server
 * reports the saved draft's difference from its live release, and
 * separately whether the inputs publishing would pin differ (an input was
 * published again, or the draft switched inputs): only it can resolve
 * those. Without unsaved edits its word decides. With them, differing
 * inputs mark while the shown definition reads the same sources as the
 * saved one (the server resolved those), and otherwise the shown definition is compared
 * with the published one: `published` when the editor knows it (opened at
 * or equal to the release, or published or restored it since), or the saved
 * definition once the server confirmed it equal. So undoing back to the
 * published definition clears the mark, but never hides an input change.
 * Without a known published definition, any unsaved edit counts. Signatures
 * are of the definition alone; the name is not part of a release.
 * Never-published items say "Not published" instead.
 */
export function hasUnpublishedChanges(state: {
  version: number | undefined;
  publishedVersion: number | null | undefined;
  /** The server's word on whether the saved draft differs from the release. */
  savedDiffers?: boolean | undefined;
  /** The server's word on whether its inputs differ from the release's. */
  inputsDiffer?: boolean | undefined;
  /** The saved draft's definition signature, in the same form. */
  saved?: string | undefined;
  /** The sources the saved and the shown definition read, as signatures. */
  savedSources?: string | undefined;
  currentSources?: string | undefined;
  /** The published definition's signature, when known. */
  published: string | undefined;
  /** The shown definition's signature, in the same form. */
  current: string;
  /** Unsaved edits. */
  dirty: boolean;
}): boolean {
  if (!state.publishedVersion) return false;
  if (!state.dirty)
    return state.savedDiffers ?? state.version !== state.publishedVersion;
  if (state.inputsDiffer && state.currentSources === state.savedSources)
    return true;
  const published =
    state.published ?? (state.savedDiffers === false ? state.saved : undefined);
  return published === undefined || state.current !== published;
}
