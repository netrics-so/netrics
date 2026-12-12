// Test helpers of the model editor's DOM tests (no tests of its own).
import { act } from "react";
import { vi } from "vitest";
import type { DataImpact } from "@netrics/contracts";
import type { SemanticModelDefinition } from "@netrics/domain";
import type { DataSource, ModelDraft } from "@/lib/data-api";
import { mountI18n } from "@/lib/i18n/test-render";
import { settle } from "@/test/interact";
import { allByRole, byRole } from "@/test/roles";
import { ModelEditor } from "./model-editor";

export const source = (
  id: string,
  name: string,
  fields: DataSource["fields"],
): DataSource => ({
  id,
  name,
  kind: "source",
  fields,
  generationId: null,
  rowCount: null,
  schemaVersion: 1,
  aggregated: false,
  expiresAt: null,
  connectionId: null,
});
export const sales = source("sales", "Sales", [
  { id: "date", name: "Date", type: "date", nullable: false },
  { id: "at", name: "Ordered at", type: "timestamp", nullable: false },
  { id: "app", name: "App", type: "string", nullable: false },
  { id: "amount", name: "Amount", type: "decimal", nullable: true },
]);
export const apps = source("apps", "Apps", [
  { id: "id", name: "ID", type: "string", nullable: false },
  { id: "label", name: "Label", type: "string", nullable: true },
]);

export const revenue = {
  id: "revenue",
  name: "Revenue",
  kind: "aggregate",
  datasetId: "sales",
  aggregate: { id: "revenue", name: "Revenue", op: "sum", fieldId: "amount" },
} as const;
export const orders = {
  id: "orders",
  name: "Orders",
  kind: "aggregate",
  datasetId: "sales",
  aggregate: { id: "orders", name: "Orders", op: "count" },
} as const;
export const rolling = {
  id: "rolling",
  name: "Revenue 7 days",
  kind: "rolling",
  baseMeasureId: "revenue",
  timeDimensionId: "day",
  window: { unit: "week", length: 2 },
} as const;
export const previous = {
  id: "previous",
  name: "Revenue last week",
  kind: "period_offset",
  baseMeasureId: "rolling",
  timeDimensionId: "day",
  offset: { unit: "week", length: 1 },
  output: "value",
} as const;
export const dimensions: SemanticModelDefinition["dimensions"] = [
  { id: "app", name: "App dimension", datasetId: "sales", fieldId: "app" },
  {
    id: "day",
    name: "Reporting day",
    datasetId: "sales",
    fieldId: "date",
    timeAlignment: "reporting_date",
  },
  {
    id: "moment",
    name: "Order moment",
    datasetId: "sales",
    fieldId: "at",
    timeAlignment: "instant",
  },
];
export const model = (
  measures: SemanticModelDefinition["measures"],
  extra: Partial<SemanticModelDefinition> = {},
): SemanticModelDefinition => ({
  version: 1,
  datasets: ["sales"],
  relationships: [],
  dimensions,
  measures,
  ...extra,
});
export const MODEL = "00000000-0000-4000-8000-000000000001";
export const draft = (
  definition: SemanticModelDefinition,
  overrides: Partial<ModelDraft> = {},
): ModelDraft => ({
  id: MODEL,
  name: "Sales model",
  definition,
  projectId: null,
  version: 2,
  publishedVersion: null,
  hasUnpublishedChanges: false,
  inputsDiffer: false,
  updatedAt: "2026-11-01T00:00:00.000Z",
  ...overrides,
});

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
export const impact = (dashboards: string[]): DataImpact => ({
  target: { kind: "model", id: MODEL },
  preparations: [],
  models: [],
  measures: [],
  dashboards: dashboards.map((name, index) => ({
    id: `00000000-0000-4000-8000-00000000002${index}`,
    name,
    widgets: [],
    viaFilter: false,
  })),
  screens: [],
  hidden: { preparations: 0, models: 0, dashboards: 0, screens: 0 },
  changedMeasureIds: null,
});

export type Call = { method: string; url: string; body: unknown };
/** The API: saves answer one version on, impact reads `impact`. */
export function stubApi(
  options: { impact?: DataImpact; sources?: DataSource[] } = {},
) {
  const calls: Call[] = [];
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, url: String(url), body });
    const path = String(url);
    if (path.endsWith("/models/preview"))
      return json(200, {
        releaseId: null,
        rows: [],
        warnings: [],
        operations: 1,
        provenance: [],
        appliedFilter: null,
        groupBy: [],
        stale: false,
      });
    if (path.includes("/impact"))
      return json(200, options.impact ?? impact([]));
    if (path.includes("/inputs"))
      return json(200, { sources: options.sources ?? [sales, apps] });
    if (method === "PUT" || method === "POST")
      return json(200, {
        model: draft(
          (body as { definition: SemanticModelDefinition }).definition,
          {
            version: 3,
          },
        ),
      });
    return json(404, { error: "not_found" });
  });
  vi.stubGlobal("fetch", fetch);
  return calls;
}
/** What the editor sent besides reads and previews. */
export const writes = (calls: Call[]) =>
  calls.filter((c) => c.method !== "GET" && !c.url.endsWith("/preview"));

/** jsdom lacks these; the panes are side by side. */
export function browserStubs() {
  window.matchMedia = ((query: string) => ({
    matches: true,
    media: query,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  globalThis.IntersectionObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  } as unknown as typeof IntersectionObserver;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
}

let mounted: { unmount(): Promise<void> } | null = null;
export async function unmountEditor() {
  await mounted?.unmount();
  mounted = null;
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
}
/** Mounts the editor on `initial` (null: a new model). */
export async function openEditor(
  initial: ModelDraft | null,
  locale: "en" | "de" = "en",
  sources: DataSource[] = [sales, apps],
  onDirty: (dirty: boolean) => void = () => {},
) {
  await mounted?.unmount();
  mounted = await mountI18n(
    <ModelEditor
      workspaceId="workspace"
      backHref="/workspaces/workspace/data?section=models"
      sources={sources}
      initial={initial}
      onSaved={() => {}}
      onClose={() => {}}
      onDirty={onDirty}
    />,
    locale,
  );
  await settle(20);
}

/** The header's copy of a button (PageHeader renders some twice). */
export const headerButton = (name: RegExp) =>
  [
    ...document
      .querySelector('[data-slot="page-header"]')!
      .querySelectorAll("button"),
  ].find((button) => name.test(button.textContent ?? ""))!;

/** Presses a key where the focus is. */
export async function press(key: string) {
  await act(async () => {
    (document.activeElement ?? document.body).dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true }),
    );
  });
  await settle(30);
}

/** The rows of a list table named `name`, header row left out. */
export const bodyRows = (name: string) =>
  allByRole("row", undefined, byRole("table", name)).slice(1);

/** Whether a control cannot be used (disabled, or disabled with a reason). */
export const unavailable = (control: HTMLElement) =>
  control.hasAttribute("disabled") ||
  control.getAttribute("aria-disabled") === "true" ||
  control.hasAttribute("data-disabled");
