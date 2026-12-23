// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DashboardWidget } from "@netrics/contracts";
import type { DashboardDataFilter } from "@netrics/domain";

import {
  createStudioReducer,
  initialStudioState,
  type NewWidget,
  type StudioAction,
} from "@/lib/studio-document";
import type { RowsServerNamed } from "@/lib/studio-rows";
import type { BindableTable } from "@/lib/studio-tables";

import { renderHook } from "../test-hook";
import type { WidgetPanelProps } from "../widget-panel";
import { useTypeChange } from "./use-type-change";

// A widget's type change (web UI redesign, stage 5, Task 3): a rows type
// waits for the server's check and the personal-field question; a newer
// choice, another widget or the inspector gone drops it (#948, #1022);
// the table mappings proposed with it come along (#947).

const probe = vi.hoisted(() => ({
  calls: [] as Array<(named: object) => void>,
}));
vi.mock("@/lib/rows-probe", () => ({
  probeRowsPersonal: () => new Promise((resolve) => probe.calls.push(resolve)),
}));
const asked = vi.hoisted(() => ({
  questions: [] as Array<{ title: string; resolve: (yes: boolean) => void }>,
}));
vi.mock("@/components/confirm-dialog", () => ({
  useConfirmation: () => ({
    ask: (question: { title: string }) =>
      new Promise<boolean>((resolve) =>
        asked.questions.push({ title: question.title, resolve }),
      ),
    dialog: null,
  }),
}));

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const TABLE = ID(80);

const tables: BindableTable[] = [
  {
    id: TABLE,
    name: "Customers",
    kind: "manual",
    fields: [
      { id: "id", name: "ID", type: "string", nullable: false },
      {
        id: "email",
        name: "Email",
        type: "string",
        nullable: true,
        classification: "personal",
      },
    ],
    generationId: null,
    rowCount: 3,
    schemaVersion: 1,
    aggregated: false,
    expiresAt: null,
    connectionId: null,
  },
];

const text = (n: number): DashboardWidget => ({
  type: "text",
  id: ID(n),
  x: 0,
  y: 0,
  w: 4,
  h: 2,
  title: null,
  text: "Hello",
  options: { size: "body", align: "start" },
});

const rowsMade: { widget: NewWidget } = {
  widget: {
    type: "rows",
    title: null,
    options: {},
    binding: {
      source: { table: { ref: TABLE } },
      columns: [{ id: "id" }, { id: "email" }],
      sort: { columnId: "id", direction: "asc" },
      limit: 10,
      exclusions: [],
    },
  } as NewWidget,
};
const clockMade: { widget: NewWidget } = {
  widget: {
    type: "clock",
    title: null,
    options: { timeZone: "Europe/Berlin", hour12: false, showDate: true },
  } as NewWidget,
};

const appFilter: DashboardDataFilter = {
  id: "app",
  name: "App",
  type: "string",
  mode: "values",
  mappings: [{ modelId: ID(41), dimensionId: "app" }],
  defaultValue: null,
};

const actions: StudioAction[] = [];
const props = (
  widget: DashboardWidget,
  dataFilters: DashboardDataFilter[] = [],
): WidgetPanelProps => ({
  widget,
  workspaceId: ID(99),
  metrics: [],
  images: [],
  problems: [],
  tables,
  models: [],
  dataFilters,
  dispatch: (action) => actions.push(action),
});

let hook: Awaited<ReturnType<typeof renderHook>> | null = null;
async function mount(initial: WidgetPanelProps) {
  const view = await renderHook(useTypeChange, initial);
  hook = view as never;
  return view;
}

beforeEach(() => {
  actions.length = 0;
  probe.calls.length = 0;
  asked.questions.length = 0;
});
afterEach(async () => {
  await hook?.unmount();
  hook = null;
});

const NOTHING_PERSONAL: RowsServerNamed = { checked: true };
const changes = () =>
  actions.filter((action) => action.type === "changeWidgetType");

describe("useTypeChange", () => {
  it("a newer choice drops the pending change (#948)", async () => {
    const view = await mount(props(text(21)));
    await view.run(() => view.current().changeType(rowsMade));
    expect(probe.calls).toHaveLength(1);
    // Another type chosen while the check runs: it is made at once.
    await view.run(() => view.current().changeType(clockMade));
    expect(changes().map((action) => action.widget.type)).toEqual(["clock"]);
    await view.run(() => probe.calls[0]!(NOTHING_PERSONAL));
    expect(asked.questions).toEqual([]);
    expect(changes().map((action) => action.widget.type)).toEqual(["clock"]);
  });

  it("a newer choice while its question is open drops the confirmed change (#948)", async () => {
    const view = await mount(props(text(21)));
    await view.run(() => view.current().changeType(rowsMade));
    await view.run(() =>
      probe.calls[0]!({
        checked: true,
        columns: ["email"],
        fields: ["email"],
      } satisfies RowsServerNamed),
    );
    expect(asked.questions).toHaveLength(1);
    await view.run(() => view.current().changeType(clockMade));
    await view.run(() => asked.questions[0]!.resolve(true));
    expect(changes().map((action) => action.widget.type)).toEqual(["clock"]);
  });

  it("another widget selected drops it (#948)", async () => {
    const view = await mount(props(text(21)));
    await view.run(() => view.current().changeType(rowsMade));
    await view.rerender(props(text(22)));
    await view.run(() => probe.calls[0]!(NOTHING_PERSONAL));
    expect(asked.questions).toEqual([]);
    expect(changes()).toEqual([]);
  });

  it("the inspector unmounting drops it (#1022)", async () => {
    const view = await mount(props(text(21)));
    await view.run(() => view.current().changeType(rowsMade));
    await view.unmount();
    hook = null;
    probe.calls[0]!(NOTHING_PERSONAL);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(asked.questions).toEqual([]);
    expect(changes()).toEqual([]);
  });

  it("a rows type waits for its consent and is dropped on Cancel (#948)", async () => {
    const view = await mount(props(text(21)));
    await view.run(() => view.current().changeType(rowsMade));
    // Nothing is made before the server answered and the question too.
    expect(changes()).toEqual([]);
    await view.run(() =>
      probe.calls[0]!({
        checked: true,
        columns: ["email"],
        fields: ["email"],
      } satisfies RowsServerNamed),
    );
    expect(asked.questions.map((question) => question.title)).toEqual([
      "Show personal fields on screens?",
    ]);
    expect(changes()).toEqual([]);
    await view.run(() => asked.questions[0]!.resolve(false));
    expect(changes()).toEqual([]);

    // Confirmed: made, with exactly the fields asked for.
    await view.run(() => view.current().changeType(rowsMade));
    await view.run(() =>
      probe.calls[1]!({
        checked: true,
        columns: ["email"],
        fields: ["email"],
      } satisfies RowsServerNamed),
    );
    await view.run(() => asked.questions[1]!.resolve(true));
    expect(changes()).toHaveLength(1);
    expect(changes()[0]!.widget).toMatchObject({
      type: "rows",
      binding: { personalFields: ["email"] },
    });
  });

  it("proposed mappings come along into the filters as they are when the change lands (#947)", async () => {
    const view = await mount(props(text(21), [appFilter]));
    const proposed = {
      ...appFilter,
      mappings: [...appFilter.mappings, { table: TABLE, fieldId: "id" }],
    };
    await view.run(() =>
      view.current().changeType({ ...rowsMade, filters: [proposed] }),
    );
    await view.run(() => probe.calls[0]!(NOTHING_PERSONAL));
    // The catalogue names Email personal: asked, and confirmed.
    await view.run(() => asked.questions[0]!.resolve(true));
    const [change] = changes();
    // Only what was proposed, not the filters as they were then.
    expect(change!.addMappings).toEqual([
      {
        filterId: "app",
        mapping: { table: TABLE, fieldId: "id" },
        basis: expect.any(String),
      },
    ]);
    // Applied to the filters as they are now: a filter added meanwhile
    // stays, and the proposal joins the one it was made for.
    let n = 500;
    const reducer = createStudioReducer(() => ID(n++));
    const meanwhile: DashboardDataFilter = {
      ...appFilter,
      id: "country",
      name: "Country",
      mappings: [{ modelId: ID(41), dimensionId: "country" }],
    };
    const state = initialStudioState(
      {
        id: ID(1),
        name: "Overview",
        projectId: null,
        version: 1,
        createdAt: "2026-10-01T00:00:00.000Z",
        updatedAt: "2026-10-01T00:00:00.000Z",
        archivedAt: null,
        settings: {
          showHeader: true,
          autoAdvance: true,
          defaultSlideSeconds: 20,
          transition: "fade",
          themeBuiltin: "netrics_dark",
          themeId: null,
          accentColor: null,
          logoImageId: null,
          dataFilters: [appFilter, meanwhile],
        },
        primaryFormat: "16x9",
        slides: [
          {
            id: ID(2),
            name: null,
            durationSeconds: null,
            enabled: true,
            background: null,
            logoImageId: null,
            scope: {},
            widgets: [text(21)],
            position: 0,
            layouts: [],
            formatWarnings: [],
          },
        ],
        tiles: [],
      },
      "en",
    );
    const after = reducer(state, change!);
    expect(after.draft.settings.dataFilters).toEqual([proposed, meanwhile]);
  });
});
