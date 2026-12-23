// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import type { PublishedModelCatalog } from "@netrics/contracts";
import type { RowsWidgetBinding } from "@netrics/domain";

import { renderI18n } from "@/lib/i18n/test-render";
import type { StudioAction } from "@/lib/studio-document";
import type { RowsServerNamed, RowsWidget } from "@/lib/studio-rows";
import type { BindableTable } from "@/lib/studio-tables";

import { RowsFields } from "./rows-fields";
import {
  answerDialog,
  byLabel,
  deferred,
  dialogText,
  renderHook,
  setValue,
} from "./test-hook";

// The rows widget's editor (#948, R2): source, columns, sort, limit, row
// filter, shared filters and the personal-field confirmation.

const TABLE = "00000000-0000-4000-8000-0000000000aa";
const PREPARED = "prepared:00000000-0000-4000-8000-0000000000dd:kept";
const MODEL = "00000000-0000-4000-8000-000000000010";
const table = (
  overrides: Partial<BindableTable> & Pick<BindableTable, "id" | "name">,
): BindableTable => ({
  kind: "manual",
  fields: [],
  generationId: null,
  rowCount: 3,
  schemaVersion: 1,
  aggregated: false,
  expiresAt: null,
  connectionId: null,
  ...overrides,
});
const tables: BindableTable[] = [
  table({
    id: TABLE,
    name: "Customers",
    fields: [
      { id: "id", name: "ID", type: "string", nullable: false },
      {
        id: "email",
        name: "Email",
        type: "string",
        nullable: true,
        classification: "personal",
      },
      { id: "amount", name: "Amount", type: "decimal", nullable: false },
      { id: "raw", name: "Raw", type: "json", nullable: true },
    ],
  }),
  table({
    id: PREPARED,
    name: "Teams",
    kind: "prepared",
    schemaVersion: 3,
    fields: [{ id: "team", name: "Team", type: "string", nullable: false }],
  }),
];
const models: PublishedModelCatalog["models"] = [
  {
    modelId: MODEL,
    modelName: "Sales",
    measures: [{ id: "revenue", name: "Revenue" }],
    dimensions: [{ id: "country", name: "Country", type: "string" }],
  },
];
const widget = (patch: Partial<RowsWidgetBinding> = {}): RowsWidget => ({
  type: "rows",
  id: "00000000-0000-4000-8000-000000000001",
  x: 0,
  y: 0,
  w: 6,
  h: 4,
  title: null,
  options: {},
  binding: {
    source: { table: { ref: TABLE } },
    columns: [{ id: "id" }, { id: "amount", label: "Total" }],
    sort: { columnId: "amount", direction: "desc" },
    limit: 10,
    exclusions: [],
    ...patch,
  },
});
const render = (
  rows: RowsWidget,
  locale: "en" | "de" = "en",
  extra: Partial<Parameters<typeof RowsFields>[0]> = {},
) =>
  renderI18n(
    <RowsFields
      widget={rows}
      models={models}
      tables={tables}
      filters={[]}
      dispatch={() => {}}
      workspaceId="00000000-0000-4000-8000-0000000000ff"
      versions={[]}
      {...extra}
    />,
    locale,
  );
/** A select's chosen option's text. */
const selected = (html: string, id: string) =>
  new RegExp(
    `id="[^"]*-${id}"[^>]*>.*?<option[^>]*selected=""[^>]*>([^<]*)<`,
  ).exec(html)?.[1];

describe("the rows widget's fields (#948)", () => {
  it("edits columns in order, with headings, the sort and the rows", () => {
    const html = render(widget());
    expect(html).toContain("Column 1");
    expect(html).toContain("Column 2");
    expect(html).toContain('value="Total"');
    expect(html).toContain('placeholder="As the field: ID"');
    // JSON fields are no column; the personal one is marked.
    expect(html).not.toContain(">Raw<");
    expect(html).toContain("Email (personal)");
    expect(selected(html, "sort")).toBe("Total");
    expect(selected(html, "direction")).toBe("Descending");
    expect(html).toMatch(/type="number" min="1" max="50"[^>]*value="10"/);
    expect(html).toContain("Add row filter");
    // A number format per numeric column (#959), over its field's.
    expect(html).toContain("Number format");
    expect(html).toMatch(/<details class="measure-formats"[^>]*>/);
    expect(
      render(
        widget({
          columns: [{ id: "id" }],
          sort: { columnId: "id", direction: "asc" },
        }),
      ),
    ).not.toContain("Number format");
    expect(html).toContain("Shows the table&#x27;s rows.");
    // Nothing personal shown: no confirmation section.
    expect(html).not.toContain("Personal fields");
    // The first column cannot move up, the last not down.
    expect(html).toMatch(/disabled="" aria-label="Move column 1 up"/);
    expect(html).toMatch(/disabled="" aria-label="Move column 2 down"/);
  });

  it("says which personal columns screens show once confirmed", () => {
    const html = render(
      widget({
        columns: [{ id: "email" }, { id: "id" }],
        sort: { columnId: "id", direction: "asc" },
        personalFields: ["email"],
      }),
    );
    expect(html).toContain("Personal fields");
    expect(html).toContain(
      "Shown on TVs and kiosks after your confirmation: Email.",
    );
    const unconfirmed = render(
      widget({
        columns: [{ id: "email" }],
        sort: { columnId: "email", direction: "asc" },
      }),
      "de",
    );
    expect(unconfirmed).toContain(
      "Erst nach deiner Bestätigung auf TVs und Kiosken sichtbar: Email.",
    );
    expect(unconfirmed).toContain("Personenbezogene Felder erlauben");
  });

  it("labels a model's rows as distinct combinations", () => {
    const html = render(
      widget({
        source: { modelId: MODEL },
        columns: [{ id: "country" }],
        sort: { columnId: "country", direction: "asc" },
      }),
    );
    expect(html).toContain(
      "Shows distinct combinations of the chosen columns, not individual rows.",
    );
    // A model's dimensions may read personal fields: the confirmation is
    // offered there.
    expect(html).toContain("Allow personal fields…");
  });

  it("follows a preparation's latest version or a pinned one, and says it shows combinations", () => {
    const html = render(
      widget({
        source: { table: { ref: PREPARED } },
        columns: [{ id: "team" }],
        sort: { columnId: "team", direction: "asc" },
      }),
      "de",
    );
    expect(html).toContain("Version");
    expect(html).toContain("Neueste veröffentlichte");
    expect(html).toContain(
      "Zeigt unterschiedliche Kombinationen der gewählten Spalten",
    );
  });

  it("keeps a column whose field is gone, to be changed", () => {
    expect(
      render(
        widget({
          columns: [{ id: "gone" }],
          sort: { columnId: "gone", direction: "asc" },
        }),
      ),
    ).toContain("gone (not in the source)");
  });

  it("shows an applied row filter in the condition builder", () => {
    const html = render(
      widget({
        filter: {
          kind: "call",
          fn: "gt",
          args: [
            { kind: "field", fieldId: "amount" },
            { kind: "literal", type: "decimal", value: "5" },
          ],
        },
      }),
    );
    expect(html).toContain("Row filter");
    expect(html).toContain("Remove row filter");
    expect(html).not.toContain("Add row filter");
  });
});

describe("review of #1021", () => {
  it("offers the confirmation when a read refuses a column that became personal, naming it", () => {
    const html = render(widget(), "en", {
      preview: {
        widgetId: "00000000-0000-4000-8000-000000000001",
        status: "outage",
        columns: [],
        rows: [],
        totalRows: 0,
        distinct: true,
        error: "rows_personal_field_unconfirmed",
        personalColumns: ["amount"],
        personalFieldIds: ["amount"],
        exclusions: [],
      },
    });
    expect(html).toContain("Personal fields");
    // Named by its heading.
    expect(html).toContain(
      "Shown on TVs and kiosks only after your confirmation: Total.",
    );
    expect(html).toContain("Allow personal fields…");
  });

  it("lists sources without a usable column, disabled, and says why", () => {
    const html = render(widget(), "en", {
      tables: [
        ...tables,
        table({
          id: "00000000-0000-4000-8000-0000000000ab",
          name: "Raw events",
          fields: [{ id: "raw", name: "Raw", type: "json", nullable: true }],
        }),
      ],
      models: [
        ...models,
        {
          modelId: "00000000-0000-4000-8000-000000000011",
          modelName: "Totals",
          measures: [{ id: "n", name: "N" }],
          dimensions: [],
        },
      ],
    });
    expect(html).toMatch(
      /<option[^>]*disabled=""[^>]*>Raw events \(no columns to show\)<\/option>/,
    );
    expect(html).toMatch(
      /<option[^>]*disabled=""[^>]*>Totals \(no columns to show\)<\/option>/,
    );
    expect(html).toContain("Sources without a field a column can show");
    expect(
      render(widget(), "de", {
        models: [
          ...models,
          {
            modelId: "00000000-0000-4000-8000-000000000011",
            modelName: "Totals",
            measures: [{ id: "n", name: "N" }],
            dimensions: [],
          },
        ],
      }),
    ).toContain("Totals (keine Spalten zum Zeigen)");
  });

  it("names a model column whose classification is unknown", () => {
    const html = render(
      widget({
        source: { modelId: MODEL },
        columns: [{ id: "country" }],
        sort: { columnId: "country", direction: "asc" },
      }),
    );
    expect(html).toContain(
      "Shown on TVs and kiosks only after your confirmation: Country.",
    );
  });
});

describe("late answers of the column checks (#948 review; web UI redesign, stage 5, Task 3)", () => {
  // A table whose fields are none of them personal: no question is asked,
  // so an answer is applied as soon as the server's check gives it.
  const PLAIN = "00000000-0000-4000-8000-0000000000bb";
  const OTHER = "00000000-0000-4000-8000-0000000000bc";
  const plain: BindableTable[] = [PLAIN, OTHER].map((id) =>
    table({
      id,
      name: id === PLAIN ? "Orders" : "Teams",
      fields: [
        { id: "id", name: "ID", type: "string", nullable: false },
        { id: "amount", name: "Amount", type: "decimal", nullable: false },
        { id: "country", name: "Country", type: "string", nullable: true },
        {
          id: "email",
          name: "Email",
          type: "string",
          nullable: true,
          classification: "personal",
        },
      ],
    }),
  );
  const rows = (ref: string): RowsWidget => ({
    ...widget(),
    binding: {
      source: { table: { ref } },
      columns: [{ id: "id" }],
      sort: { columnId: "id", direction: "asc" },
      limit: 10,
      exclusions: [],
    },
  });
  type Props = Parameters<typeof RowsFields>[0];
  let view: { unmount(): Promise<void> } | null = null;
  afterEach(async () => {
    await view?.unmount();
    view = null;
  });
  /** The editor with the server's checks held by the test. */
  async function mount(ref: string) {
    const answers: Array<(named: RowsServerNamed) => void> = [];
    const actions: StudioAction[] = [];
    const props = (of: RowsWidget): Props => ({
      widget: of,
      models: [],
      tables: plain,
      filters: [],
      dispatch: (action) => actions.push(action),
      workspaceId: "00000000-0000-4000-8000-0000000000ff",
      versions: [],
      preview: null,
      probeColumns: () => {
        const answer = deferred<RowsServerNamed>();
        answers.push(answer.resolve);
        return answer.promise;
      },
    });
    const hook = await renderHook((given: Props) => given, props(rows(ref)), {
      show: (given) => <RowsFields {...given} />,
    });
    view = hook;
    return { hook, answers, actions, props };
  }
  const columns = (actions: StudioAction[]) =>
    actions.map(
      (action) =>
        (action as { patch: { binding: RowsWidget["binding"] } }).patch.binding
          .columns,
    );

  it("a late answer for a column changed again is not applied", async () => {
    const { hook, answers, actions } = await mount(PLAIN);
    const field = byLabel<HTMLSelectElement>("Field");
    await setValue(field, "amount");
    await setValue(field, "country");
    expect(answers).toHaveLength(2);
    // The newer choice's answer first: applied.
    await hook.run(() => answers[1]!({ checked: true }));
    expect(columns(actions)).toEqual([[{ id: "country" }]]);
    // The older one after it: dropped.
    await hook.run(() => answers[0]!({ checked: true }));
    expect(columns(actions)).toEqual([[{ id: "country" }]]);
  });

  it("a late answer for a column changed again asks nothing", async () => {
    const { hook, answers, actions } = await mount(PLAIN);
    const field = byLabel<HTMLSelectElement>("Field");
    // A personal field first (its answer would ask), then a plain one.
    await setValue(field, "email");
    await setValue(field, "country");
    await hook.run(() => answers[1]!({ checked: true }));
    await hook.run(() => answers[0]!({ checked: true }));
    expect(dialogText()).toBeNull();
    expect(columns(actions)).toEqual([[{ id: "country" }]]);
  });

  it("a column changed again while its question is open is not applied after the answer", async () => {
    const { hook, answers, actions } = await mount(PLAIN);
    const field = byLabel<HTMLSelectElement>("Field");
    await setValue(field, "email");
    await hook.run(() => answers[0]!({ checked: true }));
    expect(dialogText()).toContain("Email is classified personal.");
    // The column changed again while the question is open.
    await setValue(field, "country");
    await answerDialog("Show on screens");
    expect(columns(actions)).toEqual([]);
  });

  it("an answer after the source changed is not applied", async () => {
    const { hook, answers, actions, props } = await mount(PLAIN);
    await setValue(byLabel<HTMLSelectElement>("Field"), "amount");
    expect(answers).toHaveLength(1);
    // Another table chosen meanwhile (an undo, say): the answer was for
    // the old one.
    await hook.rerender(props(rows(OTHER)));
    await hook.run(() => answers[0]!({ checked: true }));
    expect(actions).toEqual([]);
  });
});
