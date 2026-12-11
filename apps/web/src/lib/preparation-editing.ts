import {
  CAST_FAILURE_CODES,
  DataProcessingError,
  canonicalJson,
  type PreparationGraph,
  type PreparationNode,
} from "@netrics/domain";
import {
  dataErrorKey,
  dataErrorLocation,
  type DataErrorLocation,
} from "./data-editing";
import { preparationNodeSchema } from "@netrics/contracts";
import { ApiError } from "./api";

export type PreparationEditProblem =
  | "missingStep"
  | "outputIdentity"
  | "sourceInUse"
  | "chooseInput"
  | "branchMove"
  | "noNeighbour"
  | "cycle"
  | "identityChanged"
  | "appendDuplicate";
export class PreparationEditError extends Error {
  constructor(public readonly problem: PreparationEditProblem) {
    super(problem);
  }
}
function fail(problem: PreparationEditProblem): never {
  throw new PreparationEditError(problem);
}
export function preparationStepInputs(node: PreparationNode): string[] {
  if (node.type === "source") return [];
  if (node.type === "append") return node.inputs;
  if (node.type === "join") return [node.left, node.right];
  return [node.input];
}
export type PreparationStepState = "failed" | "affected";
/** The failed step and every step that reads its result, directly or through others. Empty if the step is not in the graph. */
export function preparationStepStates(
  graph: PreparationGraph,
  failedNodeId: string,
): Map<string, PreparationStepState> {
  const states = new Map<string, PreparationStepState>();
  if (!graph.nodes.some((node) => node.id === failedNodeId)) return states;
  // Follow inputs, not list order: an independent branch listed later stays unmarked.
  const users = new Map<string, string[]>();
  for (const node of graph.nodes)
    for (const input of preparationStepInputs(node))
      users.set(input, [...(users.get(input) ?? []), node.id]);
  states.set(failedNodeId, "failed");
  const queue = [failedNodeId];
  for (let id = queue.shift(); id !== undefined; id = queue.shift())
    for (const user of users.get(id) ?? [])
      if (!states.has(user)) {
        states.set(user, "affected");
        queue.push(user);
      }
  return states;
}
/** The location if its step exists in `graph`, else null (the caller falls back to the banner). */
export function preparationStepFailure(
  location: DataErrorLocation,
  graph: PreparationGraph,
): { nodeId: string; fieldId?: string } | null {
  const { nodeId, fieldId } = location;
  if (!nodeId || !graph.nodes.some((node) => node.id === nodeId)) return null;
  return { nodeId, ...(fieldId ? { fieldId } : {}) };
}
/**
 * The message key for a failure of step `nodeId` in `graph`: a type change
 * whose values do not convert gets its own message (#643), others the key of
 * their code.
 */
export function preparationStepErrorKey(
  failure: unknown,
  graph: PreparationGraph,
  nodeId: string,
): ReturnType<typeof dataErrorKey> | "conversion" {
  const code =
    failure instanceof ApiError || failure instanceof DataProcessingError
      ? failure.code
      : "";
  const node = graph.nodes.find((node) => node.id === nodeId);
  return node?.type === "cast" && CAST_FAILURE_CODES.has(code)
    ? "conversion"
    : dataErrorKey(failure);
}
/**
 * What a failed check of a step change means for the editor (#643):
 * - "proposal": the changed step itself failed. The change is not applied;
 *   the step form stays open and the step list shows the proposed graph with
 *   the step marked failed, so the user can fix the settings or cancel.
 * - "applied": another step failed. The change applies and that step is marked.
 * - "form": the failure names no step of the graph; the form shows it.
 */
export function preparationChangeFailure(
  failure: unknown,
  next: PreparationGraph,
  changedIds: readonly string[],
): "proposal" | "applied" | "form" {
  const step = preparationStepFailure(dataErrorLocation(failure), next);
  if (!step) return "form";
  return changedIds.includes(step.nodeId) ? "proposal" : "applied";
}
/**
 * How the editor reacts to a failed check of a step change, from
 * `preparationChangeFailure` and whether a step form is open for it:
 * - `proposal`: show the proposed graph with the failed step marked (only
 *   while a form is open); any earlier proposal is dropped otherwise, so an
 *   old marking never stays beside a new failure.
 * - `previewStale`: whether the sample is marked out of date afterwards, or
 *   null to keep the mark the failed check set. When the graph stays as it
 *   was (a refused change, or a failure that names no step), the sample is
 *   as current as before the check: `staleBefore` is restored, so a mark
 *   from a step that already failed is kept (#654). Only an applied change,
 *   or the open form of a failed proposal, keeps the check's mark.
 * - `banner`: "step" shows the step's message in the banner (no form, no
 *   marker), "clear" removes the banner (the form shows it), "keep" leaves
 *   what the check showed.
 */
export function preparationChangeRejection(
  outcome: "proposal" | "applied" | "form",
  fromForm: boolean,
  /** Whether the sample was marked out of date before the check. */
  staleBefore = false,
): {
  proposal: boolean;
  previewStale: boolean | null;
  banner: "step" | "clear" | "keep";
} {
  if (outcome === "applied")
    return { proposal: false, previewStale: null, banner: "keep" };
  if (outcome === "proposal")
    return fromForm
      ? { proposal: true, previewStale: null, banner: "keep" }
      : { proposal: false, previewStale: staleBefore, banner: "step" };
  return {
    proposal: false,
    previewStale: staleBefore,
    banner: fromForm ? "clear" : "keep",
  };
}
/** A step change failure the editor already shows on the failed step; the step form shows nothing more. */
export class PreparationStepFailureShown extends Error {
  constructor(public readonly location: DataErrorLocation) {
    super("preparation_step_failure_shown");
  }
}
interface NamedField {
  id: string;
  name: string;
}
/**
 * A column's display name for a step error: the current preview, a step that
 * names it (calculate, rename), the source data the graph reads, else the id.
 */
export function preparationFieldName(
  graph: PreparationGraph,
  sources: readonly { id: string; fields: readonly NamedField[] }[],
  fieldId: string,
  previewFields: readonly NamedField[] = [],
): string {
  const previewed = previewFields.find((field) => field.id === fieldId);
  if (previewed) return previewed.name;
  for (const node of graph.nodes)
    if (node.type === "calculate" && node.fieldId === fieldId) return node.name;
  for (const node of graph.nodes)
    if (node.type === "rename" && Object.hasOwn(node.names, fieldId))
      return node.names[fieldId]!;
  for (const node of graph.nodes)
    if (node.type === "source") {
      const field = sources
        .find((source) => source.id === node.datasetId)
        ?.fields.find((field) => field.id === fieldId);
      if (field) return field.name;
    }
  return fieldId;
}
function rewire(
  node: PreparationNode,
  from: string,
  to: string,
): PreparationNode {
  if (node.type === "append") {
    // Appending one step to itself would duplicate its rows.
    if (node.inputs.includes(from) && node.inputs.includes(to))
      fail("appendDuplicate");
    return {
      ...node,
      inputs: node.inputs.map((id) => (id === from ? to : id)),
      ...(node.columnMappings
        ? {
            columnMappings: Object.fromEntries(
              Object.entries(node.columnMappings).map(([id, mapping]) => [
                id === from ? to : id,
                mapping,
              ]),
            ),
          }
        : {}),
    };
  }
  if (node.type === "join")
    return {
      ...node,
      left: node.left === from ? to : node.left,
      right: node.right === from ? to : node.right,
    };
  return "input" in node && node.input === from ? { ...node, input: to } : node;
}
function assertGraph(graph: PreparationGraph) {
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  if (nodes.size !== graph.nodes.length) fail("identityChanged");
  const done = new Set<string>(),
    visiting = new Set<string>();
  const visit = (id: string) => {
    if (visiting.has(id)) fail("cycle");
    if (done.has(id)) return;
    const node = nodes.get(id);
    if (!node) fail("missingStep");
    visiting.add(id);
    preparationStepInputs(node).forEach(visit);
    visiting.delete(id);
    done.add(id);
  };
  graph.nodes.forEach((node) => visit(node.id));
  graph.outputs.forEach((id) => {
    if (!nodes.has(id)) fail("missingStep");
  });
}
/** Choices exclude the step and its descendants, so editing a merge cannot create a cycle. */
export function preparationInputNodes(
  graph: PreparationGraph,
  stepId: string,
): PreparationNode[] {
  const blocked = new Set([stepId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const node of graph.nodes)
      if (
        !blocked.has(node.id) &&
        preparationStepInputs(node).some((id) => blocked.has(id))
      ) {
        blocked.add(node.id);
        changed = true;
      }
  }
  return graph.nodes.filter((node) => !blocked.has(node.id));
}
/** Replace exactly one operation while retaining all branches and public identities. */
export function replacePreparationStep(
  graph: PreparationGraph,
  stepId: string,
  replacements: PreparationNode[],
): PreparationGraph {
  const original = graph.nodes.find((node) => node.id === stepId);
  if (!original) fail("missingStep");
  const replacement = replacements.find((node) => node.id === stepId);
  if (
    !replacement ||
    replacement.type !== original.type ||
    replacements.filter((node) => node.id === stepId).length !== 1
  )
    fail("identityChanged");
  if (
    original.type === "calculate" &&
    replacement.type === "calculate" &&
    original.fieldId !== replacement.fieldId
  )
    fail("identityChanged");
  if (
    original.type === "join" &&
    replacement.type === "join" &&
    original.rightPrefix !== replacement.rightPrefix
  )
    fail("identityChanged");
  const next = {
    ...graph,
    nodes: graph.nodes.flatMap((node) =>
      node.id === stepId ? replacements : [node],
    ),
  };
  assertGraph(next);
  return next;
}
export function removePreparationStep(
  graph: PreparationGraph,
  stepId: string,
  bypass?: string,
): PreparationGraph {
  const original = graph.nodes.find((node) => node.id === stepId);
  if (!original) fail("missingStep");
  if (graph.outputs.includes(stepId)) {
    if (!("input" in original) || graph.outputs.includes(original.input))
      fail("outputIdentity");
    const predecessor = graph.nodes.find((node) => node.id === original.input);
    if (!predecessor) fail("missingStep");
    const next: PreparationGraph = {
      ...graph,
      nodes: graph.nodes
        .filter((node) => node.id !== stepId)
        .map((node) => {
          const rewired = rewire(node, predecessor.id, stepId);
          return node.id === predecessor.id
            ? { ...rewired, id: stepId }
            : rewired;
        }),
    };
    assertGraph(next);
    return next;
  }
  const inputs = preparationStepInputs(original);
  const users = graph.nodes.filter((node) =>
    preparationStepInputs(node).includes(stepId),
  );
  if (original.type === "source" && users.length) fail("sourceInUse");
  const replacement = inputs.length === 1 ? inputs[0] : bypass;
  if (inputs.length > 1 && (!replacement || !inputs.includes(replacement)))
    fail("chooseInput");
  const next = {
    ...graph,
    nodes: graph.nodes
      .filter((node) => node.id !== stepId)
      .map((node) => (replacement ? rewire(node, stepId, replacement) : node)),
  };
  assertGraph(next);
  return next;
}
/** Swap adjacent unary operations by their dependencies, never by list order alone. */
export function movePreparationStep(
  graph: PreparationGraph,
  stepId: string,
  direction: "up" | "down",
): PreparationGraph {
  const selected = graph.nodes.find((node) => node.id === stepId);
  if (!selected) fail("missingStep");
  if (!("input" in selected)) fail("branchMove");
  const users = (id: string) =>
    graph.nodes.filter((node) => preparationStepInputs(node).includes(id));
  const before =
    direction === "up"
      ? graph.nodes.find((node) => node.id === selected.input)
      : selected;
  const after = direction === "up" ? selected : users(selected.id)[0];
  if (!before || !after) fail("noNeighbour");
  if (
    !("input" in before) ||
    !("input" in after) ||
    after.input !== before.id ||
    users(before.id).length !== 1
  )
    fail("branchMove");
  if (graph.outputs.includes(before.id) || graph.outputs.includes(after.id))
    fail("outputIdentity");
  const previous = before.input;
  const next: PreparationGraph = {
    ...graph,
    nodes: graph.nodes.map((node) => {
      if (node.id === before.id) return { ...before, input: after.id };
      if (node.id === after.id) return { ...after, input: previous };
      return rewire(node, after.id, before.id);
    }),
  };
  const beforeIndex = next.nodes.findIndex((node) => node.id === before.id),
    afterIndex = next.nodes.findIndex((node) => node.id === after.id);
  [next.nodes[beforeIndex], next.nodes[afterIndex]] = [
    next.nodes[afterIndex]!,
    next.nodes[beforeIndex]!,
  ];
  assertGraph(next);
  return next;
}
/**
 * Duplicates a step that has one input. The copy goes right before it
 * (it reads the step's input, the step reads the copy), so the step, the
 * outputs and every later step keep their identities and inputs. A copied
 * calculation needs a column of its own: pass `fieldId` and `name`.
 */
export function duplicatePreparationStep(
  graph: PreparationGraph,
  stepId: string,
  copy: { id: string; fieldId?: string; name?: string },
): PreparationGraph {
  const original = graph.nodes.find((node) => node.id === stepId);
  if (!original) fail("missingStep");
  if (!("input" in original)) fail("branchMove");
  const duplicate: PreparationNode =
    original.type === "calculate"
      ? {
          ...original,
          id: copy.id,
          fieldId: copy.fieldId ?? original.fieldId,
          name: copy.name ?? original.name,
        }
      : { ...original, id: copy.id };
  const next: PreparationGraph = {
    ...graph,
    nodes: graph.nodes.flatMap((node) =>
      node.id === stepId
        ? [duplicate, { ...original, input: copy.id }]
        : [node],
    ),
  };
  assertGraph(next);
  return next;
}
export function preparationDuplicateProblem(
  graph: PreparationGraph,
  stepId: string,
): PreparationEditProblem | null {
  try {
    duplicatePreparationStep(graph, stepId, { id: `${stepId}\u0000copy` });
    return null;
  } catch (error) {
    if (error instanceof PreparationEditError) return error.problem;
    throw error;
  }
}
export function preparationMoveProblem(
  graph: PreparationGraph,
  stepId: string,
  direction: "up" | "down",
): PreparationEditProblem | null {
  try {
    movePreparationStep(graph, stepId, direction);
    return null;
  } catch (error) {
    if (error instanceof PreparationEditError) return error.problem;
    throw error;
  }
}
export function preparationRemovalProblem(
  graph: PreparationGraph,
  stepId: string,
): PreparationEditProblem | null {
  const step = graph.nodes.find((node) => node.id === stepId);
  try {
    removePreparationStep(
      graph,
      stepId,
      step ? preparationStepInputs(step)[0] : undefined,
    );
    return null;
  } catch (error) {
    if (error instanceof PreparationEditError) return error.problem;
    throw error;
  }
}

/** Suggestions are proposals only; the form must explicitly enable matching. */
export function suggestAppendColumnMapping(
  targets: readonly import("@netrics/domain").DataField[],
  source: readonly import("@netrics/domain").DataField[],
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const target of targets) {
    const exact = source.find(
      (field) => field.id === target.id && field.type === target.type,
    );
    const name = target.name.toLocaleLowerCase();
    const matches = source.filter(
      (field) =>
        field.type === target.type && field.name.toLocaleLowerCase() === name,
    );
    const targetNameIsUnique =
      targets.filter((field) => field.name.toLocaleLowerCase() === name)
        .length === 1;
    const candidate =
      exact ??
      (targetNameIsUnique && matches.length === 1 ? matches[0] : undefined);
    if (candidate && !Object.hasOwn(result, candidate.id))
      result[candidate.id] = target.id;
  }
  return result;
}
export function buildAppendStep(
  id: string,
  inputs: Array<{ id: string; mapping?: Record<string, string> }>,
): Extract<PreparationNode, { type: "append" }> {
  const mapped = inputs.filter((input) => input.mapping !== undefined);
  if (mapped.some((input) => Object.keys(input.mapping!).length === 0))
    throw new DataProcessingError("preparation_append_mapping_invalid");
  return {
    id,
    type: "append",
    inputs: inputs.map((input) => input.id),
    ...(mapped.length
      ? {
          columnMappings: Object.fromEntries(
            mapped.map((input) => [input.id, input.mapping!]),
          ),
        }
      : {}),
  };
}

/**
 * The step a form describes, for its automatic preview (#950): the nodes
 * `build` returns when every one checks against the step contract, else
 * null. A form that cannot build them yet (a half-typed formula, a missing
 * column) or builds an invalid one (an empty name, no keys) previews
 * nothing instead of asking the server.
 */
export function stepDraft(
  build: () => PreparationNode[],
): PreparationNode[] | null {
  try {
    const nodes = build();
    return nodes.length &&
      nodes.every((node) => preparationNodeSchema.safeParse(node).success)
      ? nodes
      : null;
  } catch {
    return null;
  }
}

/**
 * A key for steps or a graph that changes exactly when their preview can
 * (#950): key order is ignored, except in an append's column mappings,
 * whose order is the order of the appended columns.
 */
export function preparationKey(value: unknown): string {
  return canonicalJson(orderedMappings(value));
}
function orderedMappings(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(orderedMappings);
  if (!value || typeof value !== "object") return value;
  const record = value as Record<string, unknown>;
  if (
    record.type === "append" &&
    record.columnMappings &&
    typeof record.columnMappings === "object"
  )
    return {
      ...record,
      columnMappings: Object.fromEntries(
        Object.entries(record.columnMappings).map(([input, mapping]) => [
          input,
          Object.entries(mapping as Record<string, string>),
        ]),
      ),
    };
  return Object.fromEntries(
    Object.entries(record).map(([key, item]) => [key, orderedMappings(item)]),
  );
}
