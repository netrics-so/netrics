// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Question } from "@/components/confirm-dialog";
import type { RowsWidget } from "@/lib/studio-rows";
import type { BindableTable } from "@/lib/studio-tables";
import type { StudioEnv } from "@/lib/studio-widgets";
import { allByRole, byRole } from "@/test/roles";

import { renderHook } from "../../test-hook";
import { click, settle } from "../test-studio";
import { RowsFields } from "./rows-source";

/*
 * Where the focus goes once the personal-field question that a change of
 * a rows widget's Version asked is answered: back to Version. Safari and
 * Firefox on macOS do not focus a clicked control, so the question has no
 * opener to go back to there; the control that asked is what the question
 * names (`returnFocusTo`). Read from the question itself, as the dialog
 * reads it when it closes, in a file of its own: the confirmation is a
 * stand-in here.
 */

const asked = vi.hoisted(() => [] as Question[]);
vi.mock("@/components/confirm-dialog", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/confirm-dialog")>()),
  useConfirmation: () => ({
    ask: (question: Question) => {
      asked.push(question);
      return Promise.resolve(false);
    },
    dialog: null,
  }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/workspaces/w/dashboards/d/studio",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

const PREPARED = "prepared:00000000-0000-4000-8000-0000000000dd:kept";
const teams: BindableTable = {
  id: PREPARED,
  name: "Teams",
  kind: "prepared",
  fields: [
    { id: "team", name: "Team", type: "string", nullable: false },
    { id: "city", name: "City", type: "string", nullable: true },
  ],
  generationId: null,
  rowCount: 3,
  schemaVersion: 3,
  aggregated: false,
  expiresAt: null,
  connectionId: null,
};
const widget: RowsWidget = {
  type: "rows",
  id: "00000000-0000-4000-8000-000000000001",
  x: 0,
  y: 0,
  w: 6,
  h: 4,
  title: null,
  options: {},
  binding: {
    source: { table: { ref: PREPARED } },
    columns: [{ id: "team" }],
    sort: { columnId: "team", direction: "asc" },
    limit: 10,
    exclusions: [],
  },
};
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
// Version 2 classifies the shown field as personal: changing to it asks.
const versions = [
  { version: 3, createdAt: "2026-12-02T10:00:00.000Z", active: true },
  {
    version: 2,
    createdAt: "2026-11-20T10:00:00.000Z",
    active: false,
    outputs: {
      kept: [
        {
          id: "team",
          name: "Team",
          type: "string" as const,
          nullable: false,
          classification: "personal" as const,
        },
      ],
    },
  },
];

let view: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await view?.unmount();
  view = null;
  asked.length = 0;
  document.body.innerHTML = "";
});

type Props = Parameters<typeof RowsFields>[0];

describe("the rows widget's Version asks the personal-field question", () => {
  it("names Version as the control the focus goes back to, also after another control asked before", async () => {
    const props: Props = {
      widget,
      models: [],
      tables: [teams],
      filters: [],
      env,
      dispatch: () => {},
      workspaceId: env.workspaceId,
      versions,
      preview: null,
      probeColumns: async () => ({ checked: true }),
    };
    view = await renderHook((given: Props) => given, props, {
      show: (given) => <RowsFields {...given} />,
    });
    // Another source chosen first: the source asked last.
    await click(byRole("combobox", "Source"));
    const other = allByRole("option").find(
      (option) =>
        option.getAttribute("aria-selected") !== "true" &&
        option.getAttribute("aria-disabled") !== "true",
    );
    if (other) await click(other);
    await settle(50);
    asked.length = 0;
    await click(byRole("combobox", "Version"));
    await click(
      allByRole("option").find((option) =>
        option.textContent?.includes("Version 2"),
      )!,
    );
    await settle(50);
    expect(asked).toHaveLength(1);
    expect(asked[0]!.returnFocusTo?.current).toBe(
      byRole("combobox", "Version"),
    );
  });
});
