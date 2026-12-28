// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type {
  DashboardWidget,
  PublishedModelCatalog,
} from "@netrics/contracts";
import type { RowsWidgetBinding } from "@netrics/domain";

import type { Notice } from "@/lib/notify/notice-queue";
import type { StudioAction } from "@/lib/studio-document";
import type { RowsServerNamed, RowsWidget } from "@/lib/studio-rows";
import type { BindableTable } from "@/lib/studio-tables";
import type { StudioEnv } from "@/lib/studio-widgets";
import { studioEn } from "@/messages/studio/en";
import {
  accessibleDescription,
  accessibleName,
  allByRole,
  byRole,
  hasText,
  queryByRole,
} from "@/test/roles";

import { widgetTargetId } from "../../shared/studio-targets";
import {
  answerDialog,
  deferred,
  dialogText,
  renderHook,
} from "../../test-hook";
import {
  ID,
  click,
  inspector,
  mountStudio,
  settle,
  stubStudioBrowser,
  testDashboard,
  type as typeInto,
  mountDraft,
} from "../test-studio";
import { RowsFields } from "./rows-source";

/*
 * A rows widget's Data tab (#948): the source, the columns, the sort, the
 * rows, the row filter, the shared filters and the personal-field
 * confirmation, ported from the old rows-fields.test.tsx to the rebuilt
 * fields, by role.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/workspaces/w/dashboards/d/studio",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));
const notices = vi.hoisted(() => [] as Notice[]);
vi.mock("@/lib/notify/notify-provider", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/notify/notify-provider")>()),
  useNotify: () => (notice: Notice) => {
    notices.push(notice);
    return { dismiss() {}, update() {} };
  },
}));
// The server's check of a binding, held by the Studio-level test.
const probes = vi.hoisted(() => [] as Array<(named: unknown) => void>);
vi.mock("@/lib/rows-probe", () => ({
  probeRowsPersonal: () =>
    new Promise((resolve) => probes.push(resolve as (named: unknown) => void)),
}));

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

type Props = Parameters<typeof RowsFields>[0];
/** The canvas environment the fields read the widget's preview with. */
const env: StudioEnv = {
  workspaceId: "00000000-0000-4000-8000-0000000000ff",
  dataFilters: [],
  filterValues: {},
  timeZone: "UTC",
  fontScale: 1,
  showHeader: true,
  metrics: new Map(),
  connections: {},
  images: new Map(),
};
let view: { unmount(): Promise<void> } | null = null;
let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  notices.length = 0;
  probes.length = 0;
});
afterEach(async () => {
  await view?.unmount();
  view = null;
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

/** The fields of `rows`, outside the Studio. */
async function mount(
  rows: RowsWidget,
  locale: "en" | "de" = "en",
  extra: Partial<Props> = {},
) {
  const props: Props = {
    widget: rows,
    models,
    tables,
    filters: [],
    env,
    dispatch: () => {},
    workspaceId: "00000000-0000-4000-8000-0000000000ff",
    versions: [],
    preview: null,
    ...extra,
  };
  view = await renderHook((given: Props) => given, props, {
    locale,
    show: (given) => <RowsFields {...given} />,
  });
  return view;
}

/** A column's section, by its name. */
const column = (name: string) => byRole("group", name);
/** The options a Combobox or Select offers (opens it, reads, closes it). */
async function offered(control: HTMLElement) {
  await click(control);
  const options = allByRole("option").map((option) => ({
    name: option.textContent?.trim() ?? "",
    disabled:
      option.getAttribute("aria-disabled") === "true" ||
      option.hasAttribute("data-disabled"),
  }));
  await act(async () => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
  });
  await settle();
  return options;
}

describe("the rows widget's fields (#948)", () => {
  it("edits columns in order, with headings, the sort and the rows", async () => {
    await mount(widget());
    // One section per column, named by the column, its place said.
    expect(accessibleDescription(column("ID"))).toContain("Column 1");
    expect(accessibleDescription(column("Total"))).toContain("Column 2");
    expect(
      (byRole("textbox", "Heading", column("Total")) as HTMLInputElement).value,
    ).toBe("Total");
    expect(
      byRole("textbox", "Heading", column("ID")).getAttribute("placeholder"),
    ).toBe("As the field: ID");
    // JSON fields are no column; the personal one is marked; a field that
    // is a column already cannot be chosen again.
    const choices = await offered(byRole("combobox", "Field", column("ID")));
    expect(choices.map((choice) => choice.name)).not.toContain("Raw");
    expect(choices.map((choice) => choice.name)).toContain("Email (personal)");
    expect(choices.find((choice) => /^Amount/.test(choice.name))).toEqual({
      name: expect.stringContaining("Already a column"),
      disabled: true,
    });
    expect(byRole("combobox", "Sort by").textContent).toContain("Total");
    expect(byRole("radio", "Descending").getAttribute("aria-checked")).toBe(
      "true",
    );
    expect((byRole("spinbutton", "Rows") as HTMLInputElement).value).toBe("10");
    // A number format per numeric column (#959), over its field's.
    // Named once: the column's format group, then its list.
    const format = byRole("group", "Total: number format", column("Total"));
    expect(queryByRole("combobox", "Format", format)).not.toBeNull();
    expect(queryByRole("group", "ID: number format", column("ID"))).toBeNull();
    expect(hasText("Shows the table's rows.")).toBe(true);
    // Nothing personal shown: no confirmation section.
    expect(queryByRole("group", "Personal fields")).toBeNull();
    // The row filter is always there to write.
    expect(hasText("Row filter")).toBe(true);
  });

  it("says which personal columns screens show once confirmed", async () => {
    await mount(
      widget({
        columns: [{ id: "email" }, { id: "id" }],
        sort: { columnId: "id", direction: "asc" },
        personalFields: ["email"],
      }),
    );
    const personal = byRole("group", "Personal fields");
    expect(
      hasText(
        "Shown on TVs and kiosks after your confirmation: Email.",
        personal,
      ),
    ).toBe(true);
    await view!.unmount();
    view = null;
    await mount(
      widget({
        columns: [{ id: "email" }],
        sort: { columnId: "email", direction: "asc" },
      }),
      "de",
    );
    expect(
      hasText(
        "Erst nach deiner Bestätigung auf TVs und Kiosken sichtbar: Email.",
      ),
    ).toBe(true);
    expect(
      queryByRole("button", "Personenbezogene Felder erlauben …"),
    ).not.toBeNull();
  });

  it("labels a model's rows as distinct combinations", async () => {
    await mount(
      widget({
        source: { modelId: MODEL },
        columns: [{ id: "country" }],
        sort: { columnId: "country", direction: "asc" },
      }),
    );
    expect(
      hasText(
        "Shows distinct combinations of the chosen columns, not individual rows.",
      ),
    ).toBe(true);
    // A model's dimensions may read personal fields: the confirmation is
    // offered there.
    expect(queryByRole("button", "Allow personal fields…")).not.toBeNull();
  });

  it("follows a preparation's latest version or a pinned one, and says it shows combinations", async () => {
    await mount(
      widget({
        source: { table: { ref: PREPARED } },
        columns: [{ id: "team" }],
        sort: { columnId: "team", direction: "asc" },
      }),
      "de",
    );
    expect(byRole("combobox", "Version").textContent).toContain(
      "Neueste veröffentlichte",
    );
    expect(
      hasText("Zeigt unterschiedliche Kombinationen der gewählten Spalten"),
    ).toBe(true);
  });

  it("keeps a pinned output a later version removed, named as the measure names it", async () => {
    // Version 2 removed the output: the list has it nowhere; version 1,
    // which the widget pins, still has it with its own field.
    const gone = "prepared:00000000-0000-4000-8000-0000000000dd:gone";
    await mount(
      widget({
        source: { table: { ref: gone, version: 1 } },
        columns: [{ id: "city" }],
        sort: { columnId: "city", direction: "asc" },
      }),
      "en",
      {
        versions: [
          { version: 2, createdAt: "2026-12-02T10:00:00.000Z", active: true },
          {
            version: 1,
            createdAt: "2026-11-20T10:00:00.000Z",
            active: false,
            outputs: {
              gone: [
                { id: "city", name: "City", type: "string", nullable: true },
              ],
            },
          },
        ],
      },
    );
    // Its column reads the pinned version's field, and the source is named
    // a preparation output, as the table-bound measure names it.
    expect(byRole("combobox", "Field", column("City")).textContent).toContain(
      "City",
    );
    expect(hasText("Preparation output. Reads the table directly")).toBe(true);
  });

  it("keeps a column whose field is gone, to be changed", async () => {
    await mount(
      widget({
        columns: [{ id: "gone" }],
        sort: { columnId: "gone", direction: "asc" },
      }),
    );
    expect(byRole("combobox", "Field", column("gone")).textContent).toContain(
      "gone (not in the source)",
    );
  });

  it("shows an applied row filter in its rows", async () => {
    await mount(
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
    expect(queryByRole("group", "Condition 1")).not.toBeNull();
  });
});

describe("review of #1021", () => {
  it("offers the confirmation when a read refuses a column that became personal, naming it", async () => {
    await mount(widget(), "en", {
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
    const personal = byRole("group", "Personal fields");
    // Named by its heading.
    expect(
      hasText(
        "Shown on TVs and kiosks only after your confirmation: Total.",
        personal,
      ),
    ).toBe(true);
    expect(queryByRole("button", "Allow personal fields…")).not.toBeNull();
  });

  const unusable = {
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
  };

  it("lists sources without a usable column, disabled, and says why", async () => {
    await mount(widget(), "en", unusable);
    const source = byRole("combobox", "Source");
    expect(accessibleDescription(source)).toContain(
      "Sources without a field a column can show",
    );
    const choices = await offered(source);
    expect(
      choices.find((choice) => choice.name.includes("Raw events")),
    ).toEqual({
      name: expect.stringContaining("Raw events (no columns to show)"),
      disabled: true,
    });
    expect(choices.find((choice) => choice.name.includes("Totals"))).toEqual({
      name: expect.stringContaining("Totals (no columns to show)"),
      disabled: true,
    });
    await view!.unmount();
    view = null;
    await mount(widget(), "de", unusable);
    expect(
      (await offered(byRole("combobox", "Quelle"))).some((choice) =>
        choice.name.includes("Totals (keine Spalten zum Zeigen)"),
      ),
    ).toBe(true);
  });

  it("names a model column whose classification is unknown", async () => {
    await mount(
      widget({
        source: { modelId: MODEL },
        columns: [{ id: "country" }],
        sort: { columnId: "country", direction: "asc" },
      }),
    );
    expect(
      hasText("Shown on TVs and kiosks only after your confirmation: Country."),
    ).toBe(true);
  });
});

describe("late answers of the column checks (#948)", () => {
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
  /** The editor with the server's checks held by the test. */
  async function held(ref: string) {
    const answers: Array<(named: RowsServerNamed) => void> = [];
    const actions: StudioAction[] = [];
    const props = (of: RowsWidget): Props => ({
      widget: of,
      models: [],
      tables: plain,
      filters: [],
      env,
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
  /**
   * Chooses `name` in the first column's Field; also while a question is
   * open over it (the field stands for an edit from elsewhere then).
   */
  async function pick(name: string) {
    const field = [
      ...document.querySelectorAll<HTMLElement>('[role="combobox"]'),
    ].find((element) => accessibleName(element) === "Field")!;
    await act(async () => field.click());
    await settle();
    await click(byRole("option", name));
  }

  it("a late answer for a column changed again is not applied", async () => {
    const { hook, answers, actions } = await held(PLAIN);
    await pick("Amount");
    await pick("Country");
    expect(answers).toHaveLength(2);
    // The newer choice's answer first: applied.
    await hook.run(() => answers[1]!({ checked: true }));
    expect(columns(actions)).toEqual([[{ id: "country" }]]);
    // The older one after it: dropped.
    await hook.run(() => answers[0]!({ checked: true }));
    expect(columns(actions)).toEqual([[{ id: "country" }]]);
  });

  it("a late answer for a column changed again asks nothing", async () => {
    const { hook, answers, actions } = await held(PLAIN);
    // A personal field first (its answer would ask), then a plain one.
    await pick("Email (personal)");
    await pick("Country");
    await hook.run(() => answers[1]!({ checked: true }));
    await hook.run(() => answers[0]!({ checked: true }));
    expect(dialogText()).toBeNull();
    expect(columns(actions)).toEqual([[{ id: "country" }]]);
  });

  it("a column changed again while its question is open is not applied after the answer", async () => {
    const { hook, answers, actions } = await held(PLAIN);
    await pick("Email (personal)");
    await hook.run(() => answers[0]!({ checked: true }));
    expect(dialogText()).toContain("Email is classified personal.");
    // The column changed again while the question is open.
    await pick("Country");
    await answerDialog("Show on screens");
    expect(columns(actions)).toEqual([]);
  });

  it("an answer after the source changed is not applied", async () => {
    const { hook, answers, actions, props } = await held(PLAIN);
    await pick("Amount");
    expect(answers).toHaveLength(1);
    // Another table chosen meanwhile (an undo, say): the answer was for
    // the old one.
    await hook.rerender(props(rows(OTHER)));
    await hook.run(() => answers[0]!({ checked: true }));
    expect(actions).toEqual([]);
  });
});

describe("a rows widget in the Studio", () => {
  const SOURCE = ID(30);
  const rows = {
    type: "rows",
    id: ID(11),
    x: 0,
    y: 0,
    w: 6,
    h: 4,
    title: null,
    options: {},
    binding: {
      source: { modelId: SOURCE },
      columns: [{ id: "country" }],
      sort: { columnId: "country", direction: "asc" },
      limit: 10,
      exclusions: [],
      // Confirmed, so a new column asks nothing once checked.
      personalFields: ["country", "city"],
    },
  } as DashboardWidget;

  beforeEach(() => {
    stubStudioBrowser();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).includes("/dashboards/published-models")
          ? new Response(
              JSON.stringify({
                models: [
                  {
                    modelId: SOURCE,
                    modelName: "Sales",
                    measures: [{ id: "n", name: "N" }],
                    dimensions: [
                      { id: "country", name: "Country", type: "string" },
                      { id: "city", name: "City", type: "string" },
                    ],
                  },
                ],
              }),
              { status: 200, headers: { "content-type": "application/json" } },
            )
          : new Response("{}", { status: 503 }),
      ),
    );
  });

  it("a widget deleted while its rows check runs, then restored by Undo: the check's answer is not applied and pending.count returns to 0", async () => {
    ({ unmount } = await mountStudio(
      testDashboard([{ id: ID(2), widgets: [rows] }]),
    ));
    await settle(20);
    const bar = document.querySelector('[data-testid="studio-bar"]')!;
    const checking = () =>
      bar.textContent?.includes(studioEn.studio.bar.checking) ?? false;
    await click(document.getElementById(widgetTargetId(rows.id))!);
    expect(checking()).toBe(false);
    // A column added: the server checks it first.
    await click(byRole("combobox", "Add column", inspector()));
    await click(byRole("option", "City"));
    expect(probes).toHaveLength(1);
    expect(checking()).toBe(true);
    // Deleted while it runs, then restored by the notice's Undo.
    await click(
      byRole("button", studioEn.studio.inspector.deleteWidget, inspector()),
    );
    expect(document.getElementById(widgetTargetId(rows.id))).toBeNull();
    await act(async () => notices.at(-1)!.action!.onAction());
    await settle();
    expect(document.getElementById(widgetTargetId(rows.id))).not.toBeNull();
    // Save no longer waits for it…
    expect(checking()).toBe(false);
    // …and its answer is not applied to the restored widget.
    await act(async () => probes[0]!({ checked: true }));
    await settle();
    await click(document.getElementById(widgetTargetId(rows.id))!);
    expect(allByRole("group", /^(Country|City)$/, inspector())).toHaveLength(1);
    expect(checking()).toBe(false);
  });
});

describe("one Undo per action in the rows editor (#1466)", () => {
  const ORDERS = "00000000-0000-4000-8000-0000000000b1";
  const TEAMS = "00000000-0000-4000-8000-0000000000b2";
  const MODEL_ID = "00000000-0000-4000-8000-0000000000b3";
  const fields = [
    { id: "id", name: "ID", type: "string" as const, nullable: false },
    { id: "amount", name: "Amount", type: "decimal" as const, nullable: false },
    { id: "country", name: "Country", type: "string" as const, nullable: true },
    { id: "city", name: "City", type: "string" as const, nullable: true },
    { id: "team", name: "Team", type: "string" as const, nullable: true },
    { id: "note", name: "Note", type: "string" as const, nullable: true },
    { id: "kind", name: "Kind", type: "string" as const, nullable: true },
  ];
  const sources: BindableTable[] = [
    table({ id: ORDERS, name: "Orders", fields }),
    table({ id: TEAMS, name: "Teams", fields }),
  ];
  // A shared filter on a model dimension read from the Teams table: the
  // switch to Teams proposes its mapping (ADR 0032 §4).
  const catalog: PublishedModelCatalog["models"] = [
    {
      modelId: MODEL_ID,
      modelName: "Sales",
      measures: [{ id: "n", name: "N" }],
      dimensions: [
        {
          id: "country",
          name: "Country",
          type: "string",
          datasetId: TEAMS,
          fieldId: "country",
        },
      ],
    },
  ];
  const country = {
    id: "country",
    name: "Country",
    type: "string" as const,
    mode: "values" as const,
    mappings: [{ modelId: MODEL_ID, dimensionId: "country" }],
    defaultValue: null,
  };
  const start: RowsWidget = {
    ...widget(),
    id: ID(21),
    binding: {
      source: { table: { ref: ORDERS } },
      columns: [{ id: "id" }, { id: "amount" }],
      sort: { columnId: "id", direction: "asc" },
      limit: 10,
      exclusions: [],
    },
  };

  /** The rows fields over the real reducer; checks answer at once. */
  async function editor() {
    const draft = await mountDraft(
      testDashboard([{ id: ID(2), widgets: [start] }], {
        settings: { ...testDashboard([]).settings, dataFilters: [country] },
      }),
      (state, dispatch) => (
        <RowsFields
          widget={state.draft.slides[0]!.widgets[0] as RowsWidget}
          models={catalog}
          tables={sources}
          filters={state.draft.settings.dataFilters ?? []}
          env={env}
          dispatch={dispatch}
          workspaceId="00000000-0000-4000-8000-0000000000ff"
          versions={[]}
          preview={null}
          probeColumns={async () => ({ checked: true })}
        />
      ),
    );
    view = draft;
    return draft;
  }

  it("the source switch with its mappings, sort, direction, rows and three column edits need seven Undos", async () => {
    const draft = await editor();
    // The source switch brings the proposed mapping: one step.
    await click(byRole("combobox", "Source"));
    await click(byRole("option", /Teams/));
    await settle();
    const after = draft.state().draft;
    expect(after.settings.dataFilters![0]!.mappings).toContainEqual({
      table: TEAMS,
      fieldId: "country",
    });
    expect(draft.state().past).toHaveLength(1);
    // One column added, moved and removed.
    const columnsBefore = allByRole("combobox", "Field").length;
    await click(byRole("combobox", "Add column"));
    await click(
      allByRole("option").find(
        (option) => !option.getAttribute("aria-disabled"),
      )!,
    );
    await settle();
    expect(allByRole("combobox", "Field")).toHaveLength(columnsBefore + 1);
    await click(byRole("button", "Move column 2 down"));
    await click(byRole("button", "Remove column 1"));
    // The sort, its direction and the number of rows.
    await click(byRole("combobox", "Sort by"));
    await click(allByRole("option").at(-1)!);
    await click(byRole("radio", "Descending"));
    await typeInto(byRole("spinbutton", "Rows"), "25");
    expect(draft.steps()).toBe(7);
  });

  it("typing a column heading joins one step", async () => {
    const draft = await editor();
    const heading = byRole("textbox", "Heading", column("ID"));
    await act(async () => heading.focus());
    await typeInto(heading, "N");
    await typeInto(heading, "Nu");
    await typeInto(heading, "Num");
    expect(draft.steps()).toBe(1);
  });
});
