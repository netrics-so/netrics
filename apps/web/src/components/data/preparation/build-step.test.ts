import { describe, expect, it } from "vitest";
import type { DataField, PreparationNode } from "@netrics/domain";

import type { DataSource } from "@/lib/data-api";

import { buildStep } from "./build-step";
import type { StepFormState } from "./steps/step-state";

const FIELDS: DataField[] = [
  { id: "day", name: "Day", type: "date", nullable: false },
  { id: "app", name: "App", type: "string", nullable: true },
];
const SALES = { id: "sales", name: "Sales" } as DataSource;
const IDS = { step: "new-step", field: "new-field", prefix: "new." };

/** buildStep with the form's state `state` over input `in`. */
const build = (
  state: Partial<StepFormState>,
  initial?: PreparationNode,
  inputNodes: PreparationNode[] = [],
) =>
  buildStep({
    state: state as StepFormState,
    input: "in",
    fields: FIELDS,
    sources: [SALES],
    initial,
    inputNodes,
    newIds: IDS,
    detectCasts: [],
    castReadable: false,
    initialExpression:
      initial && "expression" in initial ? initial.expression : undefined,
    locale: "en",
    mappingFor: () => ({}),
  });

describe("buildStep", () => {
  it("builds a new step under the id the form keeps while open", () => {
    expect(build({ operation: "select", keys: ["day"] })).toEqual([
      { id: "new-step", type: "select", input: "in", fields: ["day"] },
    ]);
  });

  it("refuses a rename that names one column twice", () => {
    expect(() =>
      build({
        operation: "rename",
        renames: [
          { fieldId: "day", name: "Date" },
          { fieldId: "day", name: "When" },
        ],
      }),
    ).toThrow("preparation_rename_invalid");
  });

  it("keeps a calculation applied unchanged as the stored object", () => {
    const stored: PreparationNode = {
      id: "calc",
      type: "calculate",
      input: "in",
      fieldId: "total",
      name: "Total",
      expression: { kind: "field", fieldId: "day" },
    } as PreparationNode;
    const [node] = build(
      { operation: "calculate", name: " Total ", expressionDraft: undefined },
      stored,
    );
    expect(node).toBe(stored);
  });

  it("brings a dataset chosen as a join's input along as a source step", () => {
    const nodes = build({
      operation: "join",
      other: "dataset:sales",
      joinKeys: [{ left: "app", right: "app" }],
      mode: "left",
      cardinality: "many_to_one",
      namePrefix: "",
    } as Partial<StepFormState>);
    expect(nodes[0]).toEqual({
      id: "new-step.right",
      type: "source",
      datasetId: "sales",
    });
    expect(nodes[1]).toMatchObject({
      id: "new-step",
      type: "join",
      left: "in",
      right: "new-step.right",
      rightPrefix: "new.",
    });
  });

  it("refuses an input that is neither a step before it nor a dataset", () => {
    expect(() =>
      build({ operation: "join", other: "dataset:gone", joinKeys: [] }),
    ).toThrow("preparation_input_invalid");
  });
});
