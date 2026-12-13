/**
 * For the reference editor's DOM tests: a stored table, the stubbed API,
 * the mounted editor and how a user reaches its grid.
 */
import { act } from "react";
import { afterEach, beforeEach, vi } from "vitest";
import type { ReferenceTable } from "@/lib/data-api";
import { mountI18n } from "@/lib/i18n/test-render";
import { settle, typeInto } from "@/test/interact";
import { allByRole } from "@/test/roles";
import { NotifyProvider, useNoticeView } from "@/lib/notify/notify-provider";
import { browserStubs, headerButton } from "../model/model-test-kit";
import { ReferenceEditor } from "./reference-editor";

const DATASET = "00000000-0000-4000-8000-000000000031";
const GENERATION = "00000000-0000-4000-8000-000000000032";

export function table(rows: number, width = 3): ReferenceTable {
  const fields = [
    { id: "code", name: "Code", type: "string" as const, nullable: false },
    { id: "label", name: "Label", type: "string" as const, nullable: true },
    { id: "price", name: "Price", type: "decimal" as const, nullable: true },
    ...Array.from({ length: Math.max(0, width - 3) }, (_, index) => ({
      id: `extra_${index}`,
      name: `Extra ${index + 1}`,
      type: "string" as const,
      nullable: true,
    })),
  ].slice(0, width);
  return {
    datasetId: DATASET,
    generationId: GENERATION,
    definition: {
      key: "reference_apps",
      name: "Apps",
      version: 1,
      fields: fields.map((field) => ({
        ...field,
        classification: "internal" as const,
      })),
      keyFields: ["code"],
      grain: "one reference record",
      mode: "snapshot",
      retentionDays: null,
    },
    records: Array.from({ length: rows }, (_, index) => ({
      values: Object.fromEntries(
        fields.map((field) => [
          field.id,
          field.id === "code"
            ? `A-${index + 1}`
            : field.id === "price"
              ? `${index}.5`
              : `Value ${index + 1}`,
        ]),
      ),
    })),
  };
}

export type Call = { method: string; url: string; body: unknown };
export function stubApi(fail = false) {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      calls.push({
        method,
        url: String(url),
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      });
      await new Promise((resolve) => setTimeout(resolve, 5));
      return fail
        ? new Response(JSON.stringify({ error: "version_conflict" }), {
            status: 409,
            headers: { "content-type": "application/json" },
          })
        : new Response(
            JSON.stringify({ datasetId: DATASET, generationId: GENERATION }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
    }),
  );
  return calls;
}
export const writes = (calls: Call[]) =>
  calls.filter((c) => c.method !== "GET");
/** The values of each record the first save sent. */
export const sent = (calls: Call[]) =>
  (
    writes(calls)[0]!.body as {
      records: { values: Record<string, unknown> }[];
    }
  ).records.map((record) => record.values);

/** What the mounted editor reported, reset by each `open`. */
export const kit: {
  mounted: { unmount(): Promise<void> } | null;
  saved: number;
  dirtyStates: boolean[];
  /** Every notice shown, as title · detail. */
  notices: string[];
} = { mounted: null, saved: 0, dirtyStates: [], notices: [] };

export async function open(
  initial?: ReferenceTable,
  locale: "en" | "de" = "en",
) {
  kit.saved = 0;
  kit.dirtyStates = [];
  kit.mounted = await mountI18n(
    <NotifyProvider>
      <NoticeProbe />
      <ReferenceEditor
        workspaceId="workspace"
        backHref="/workspaces/workspace/data"
        initial={initial}
        onSaved={() => kit.saved++}
        onClose={() => {}}
        onDirty={(dirty) => kit.dirtyStates.push(dirty)}
      />
    </NotifyProvider>,
    locale,
  );
  await settle(20);
}

function NoticeProbe() {
  const current = useNoticeView().current;
  if (current) {
    const text = [current.notice.title, current.notice.detail]
      .filter(Boolean)
      .join(" · ");
    if (kit.notices.at(-1) !== text) kit.notices.push(text);
  }
  return null;
}

/** Registers the stubs and the cleanup every editor test file needs. */
export function referenceEditorHooks() {
  beforeEach(() => {
    kit.notices = [];
    browserStubs();
    Element.prototype.scrollIntoView = () => {};
  });
  afterEach(async () => {
    await kit.mounted?.unmount();
    kit.mounted = null;
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });
}

export const grid = () => allByRole("grid")[0]!;
export const bodyRows = () => allByRole("row", undefined, grid()).slice(1);
/** A data cell (the checkbox cell is left out). */
export const cell = (row: number, column: number) =>
  allByRole("gridcell", undefined, bodyRows()[row]!)[column + 1]!;
export const marked = (row: number, column: number) =>
  cell(row, column).getAttribute("aria-invalid") === "true";
export const headers = () =>
  allByRole("columnheader", undefined, grid()).map((th) => th.textContent);

export async function key(name: string, target = document.activeElement) {
  await act(async () => {
    (target ?? document.body).dispatchEvent(
      new KeyboardEvent("keydown", { key: name, bubbles: true }),
    );
  });
  await settle(20);
}
export async function editCell(row: number, column: number, text: string) {
  act(() => cell(row, column).focus());
  await key("Enter");
  const box = document.activeElement as HTMLInputElement;
  await typeInto(box, text);
  await key("Enter", box);
}
export async function paste(target: HTMLElement, text: string) {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.assign(event, { clipboardData: { getData: () => text } });
  await act(async () => {
    target.dispatchEvent(event);
  });
  await settle(20);
}
export const save = () => headerButton(/^Save reference table$/);
export const speichern = () => headerButton(/^Referenztabelle speichern$/);
/** A field's live region: what is said about its reading. */
export const announced = (field: string) =>
  document.querySelector<HTMLElement>(`[data-reading-announce="${field}"]`)!;
