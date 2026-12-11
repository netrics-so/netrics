// @vitest-environment jsdom
/**
 * Characterisation of the preparation editor and its step form (stage 2,
 * Task 26): their markup, taken from the code before it was split into
 * `preparation/`, must stay exactly the same after the split. The stored
 * strings are in `__snapshots__/`. Deleted in Task 27, which changes the
 * markup on purpose.
 */
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  DataField,
  PreparationGraph,
  PreparationNode,
} from "@netrics/domain";
import type { PreparationDraft } from "@/lib/data-api";
import { mountI18n, renderI18n } from "@/lib/i18n/test-render";
import { PreparationEditor } from "./preparation-editor";
import { StepForm } from "./step-form";

const sources = [
  {
    id: "sales",
    name: "Sales",
    fields: [],
  },
  {
    id: "regions",
    name: "Regions",
    fields: [],
  },
] as unknown as Parameters<typeof PreparationEditor>[0]["sources"];

const fields: DataField[] = [
  { id: "day", name: "Day", type: "date", nullable: false },
  { id: "amount", name: "Amount", type: "decimal", nullable: true },
  { id: "region", name: "Region", type: "string", nullable: true },
];

/** Five steps: a source and four operations on it. */
const fiveSteps: PreparationGraph = {
  version: 1,
  nodes: [
    { id: "source", type: "source", datasetId: "sales" },
    {
      id: "rename",
      type: "rename",
      input: "source",
      names: { region: "Area" },
    },
    {
      id: "net",
      type: "calculate",
      input: "rename",
      fieldId: "doubled",
      name: "Doubled",
      expression: {
        kind: "call",
        fn: "multiply",
        args: [
          { kind: "field", fieldId: "amount" },
          { kind: "literal", type: "decimal", value: "2" },
        ],
      },
    },
    {
      id: "positive",
      type: "filter",
      input: "net",
      expression: {
        kind: "call",
        fn: "gt",
        args: [
          { kind: "field", fieldId: "amount" },
          { kind: "literal", type: "decimal", value: "0" },
        ],
      },
    },
    {
      id: "unique",
      type: "deduplicate",
      input: "positive",
      keys: ["day"],
      keep: "first",
    },
  ],
  outputs: ["unique"],
};

const record: PreparationDraft = {
  id: "00000000-0000-4000-8000-000000000001",
  name: "Sales cleaned",
  graph: fiveSteps,
  projectId: null,
  version: 4,
  publishedVersion: 3,
  hasUnpublishedChanges: true,
  inputsDiffer: false,
  updatedAt: "2026-11-01T00:00:00.000Z",
};

function editor(initial: PreparationDraft | null, sourceId?: string) {
  return (
    <PreparationEditor
      workspaceId="workspace"
      sources={sources}
      initial={initial}
      {...(sourceId ? { sourceId } : {})}
      onSaved={() => {}}
      onClose={() => {}}
      onDirty={() => {}}
    />
  );
}

const sample = {
  fields: [
    ...fields,
    { id: "doubled", name: "Doubled", type: "decimal", nullable: true },
  ],
  rows: [
    { day: "2026-11-01", amount: "2.50", region: "North", doubled: "5" },
    { day: "2026-11-02", amount: "1.00", region: "South", doubled: "2" },
  ],
  truncated: false,
  rowCount: 2,
  offset: 0,
};

/** The API as the editor sees it: every preview answers `preview`. */
function stubApi(preview: (graph: PreparationGraph) => Response) {
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    if (String(url).endsWith("/preparations/preview")) {
      const body = JSON.parse(String(init?.body)) as {
        graph: PreparationGraph;
      };
      return preview(body.graph);
    }
    return new Response(JSON.stringify({ error: "not_found" }), {
      status: 404,
      headers: { "content-type": "application/json" },
    });
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

async function settle() {
  for (let i = 0; i < 5; i++)
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("preparation editor markup (Task 26 characterisation)", () => {
  it.each(["en", "de"] as const)("a new preparation (%s)", (locale) => {
    expect(renderI18n(editor(null), locale)).toMatchSnapshot();
  });
  it.each(["en", "de"] as const)(
    "a new preparation from a source (%s)",
    (locale) => {
      expect(renderI18n(editor(null, "sales"), locale)).toMatchSnapshot();
    },
  );
  it.each(["en", "de"] as const)("five steps (%s)", (locale) => {
    expect(renderI18n(editor(record), locale)).toMatchSnapshot();
  });
  it("five steps, once the first check returned", async () => {
    stubApi((graph) =>
      json(200, {
        outputs: Object.fromEntries(graph.outputs.map((id) => [id, sample])),
        warnings: [],
        rejectedRows: 0,
      }),
    );
    const mounted = await mountI18n(editor(record));
    await settle();
    expect(document.body.innerHTML).toMatchSnapshot();
    await mounted.unmount();
  });
  it("five steps with a step error", async () => {
    stubApi(() =>
      json(422, {
        error: "data_field_missing",
        nodeId: "net",
        fieldId: "amount",
      }),
    );
    const mounted = await mountI18n(editor(record));
    await settle();
    expect(document.body.innerHTML).toMatchSnapshot();
    await mounted.unmount();
  });
});

const steps: Array<[string, PreparationNode | undefined]> = [
  ["new", undefined],
  ["source", { id: "s", type: "source", datasetId: "sales" }],
  ["select", { id: "s", type: "select", input: "in", fields: ["day"] }],
  [
    "rename",
    { id: "s", type: "rename", input: "in", names: { region: "Area" } },
  ],
  [
    "cast",
    {
      id: "s",
      type: "cast",
      input: "in",
      fieldId: "region",
      to: "decimal",
      onError: "null",
      read: { decimalSeparator: ",", dateOrder: "mdy" },
    },
  ],
  [
    "replace",
    {
      id: "s",
      type: "replace",
      input: "in",
      fieldId: "region",
      from: "N",
      to: null,
    },
  ],
  ["filter", fiveSteps.nodes[3]],
  ["calculate", fiveSteps.nodes[2]],
  [
    "deduplicate",
    { id: "s", type: "deduplicate", input: "in", keys: ["day"], keep: "last" },
  ],
  [
    "append",
    {
      id: "s",
      type: "append",
      inputs: ["in", "other"],
    },
  ],
  [
    "join",
    {
      id: "s",
      type: "join",
      left: "in",
      right: "other",
      keys: [{ left: "region", right: "code" }],
      mode: "inner",
      cardinality: "one_to_one",
      rightPrefix: "r.",
      rightNamePrefix: "Region ",
    },
  ],
  [
    "group",
    {
      id: "s",
      type: "group",
      input: "in",
      keys: ["region"],
      aggregates: [
        { id: "rows", name: "Rows", op: "count" },
        { id: "total", name: "Total", op: "sum", fieldId: "amount" },
      ],
    },
  ],
  [
    "format",
    {
      id: "s",
      type: "format",
      input: "in",
      fieldId: "amount",
      format: { kind: "percent", base: "ratio", decimals: 1 },
    },
  ],
];
const stepGraph: PreparationGraph = {
  version: 1,
  nodes: [
    { id: "in", type: "source", datasetId: "sales" },
    { id: "other", type: "source", datasetId: "regions" },
  ],
  outputs: ["in", "other"],
};

describe("step form markup (Task 26 characterisation)", () => {
  it.each(steps)("%s", (_, initial) => {
    for (const locale of ["en", "de"] as const)
      expect(
        renderI18n(
          <StepForm
            workspaceId="workspace"
            input="in"
            fields={fields}
            sources={sources}
            busy={false}
            graph={stepGraph}
            {...(initial ? { initial } : {})}
            onApply={async () => undefined}
            onCancel={() => undefined}
          />,
          locale,
        ),
      ).toMatchSnapshot(locale);
  });
  it("busy", () => {
    expect(
      renderI18n(
        <StepForm
          workspaceId="workspace"
          input="in"
          fields={fields}
          sources={sources}
          busy
          initial={fiveSteps.nodes[1]}
          onApply={async () => undefined}
          onCancel={() => undefined}
        />,
      ),
    ).toMatchSnapshot();
  });
});
