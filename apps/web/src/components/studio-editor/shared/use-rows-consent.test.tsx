// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { RowsWidgetBinding } from "@netrics/domain";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { PendingEditsContext, pendingEdits } from "@/lib/studio-pending";
import { mountI18n } from "@/lib/i18n/test-render";
import {
  personalConfirmationApplies,
  type StudioDocument,
} from "@/lib/studio-document";
import type { RowsServerNamed } from "@/lib/studio-rows";
import type { BindableTable } from "@/lib/studio-tables";

import { answerDialog, dialogText, renderHook } from "../test-hook";
import { personalQuestion, useRowsWidgetConsent } from "./use-rows-consent";

// The personal-field confirmation of a new rows widget (#948, web UI
// redesign, stage 5): the server's check first, then the question
// in the app's dialog; confirming adds exactly the fields named.

const probe = vi.hoisted(() => ({
  calls: [] as Array<{
    binding: RowsWidgetBinding;
    resolve: (named: RowsServerNamed) => void;
  }>,
}));
vi.mock("@/lib/rows-probe", () => ({
  probeRowsPersonal: (
    _workspace: string,
    _filters: unknown,
    binding: RowsWidgetBinding,
  ) => new Promise((resolve) => probe.calls.push({ binding, resolve })),
}));

const TABLE = "00000000-0000-4000-8000-0000000000aa";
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
      { id: "amount", name: "Amount", type: "decimal", nullable: false },
    ],
    generationId: null,
    rowCount: 3,
    schemaVersion: 1,
    aggregated: false,
    expiresAt: null,
    connectionId: null,
  },
];

const binding = (columns: string[]): RowsWidgetBinding => ({
  source: { table: { ref: TABLE } },
  columns: columns.map((id) => ({ id })),
  sort: { columnId: columns[0]!, direction: "asc" },
  limit: 10,
  exclusions: [],
});
const rows = (columns: string[]) => ({
  type: "rows" as const,
  title: null,
  options: {},
  binding: binding(columns),
});

type Consent = ReturnType<typeof useRowsWidgetConsent>;
let hook: { unmount(): Promise<void> } | null = null;
async function mount() {
  const view = await renderHook(
    () => useRowsWidgetConsent("ws", [], tables, []),
    undefined,
    { show: (consent: Consent) => consent.dialog },
  );
  hook = view;
  return view;
}

beforeEach(() => {
  probe.calls.length = 0;
});
afterEach(async () => {
  await hook?.unmount();
  hook = null;
});

describe("the personal-field confirmation (owner decision on #948)", () => {
  it("names the personal columns and says where they show", () => {
    const en = personalQuestion(["Email", "Phone"], "en");
    expect(en.title).toBe("Show personal fields on screens?");
    expect(en.text).toContain("Email and Phone are classified personal.");
    expect(en.text).toContain("Every TV and kiosk");
    expect(en.confirm).toBe("Show on screens");
    const de = personalQuestion(["Email"], "de");
    expect(de.text).toContain("Email ist als personenbezogen eingestuft.");
    expect(de.text).toContain("Jeder TV und Kiosk");
    // Without known names (a model's label field): the general warning.
    expect(personalQuestion([], "en").text).toContain(
      "may read fields classified personal",
    );
  });

  it("asks in the app's dialog", async () => {
    const view = await mountI18n(
      <ConfirmDialog
        question={personalQuestion(["Email"], "en")}
        onConfirm={() => {}}
        onCancel={() => {}}
      />,
    );
    // In a portal: the open dialog is in the document.
    const dialog = document.querySelector('[data-slot="modal"]')!;
    expect(dialog.textContent).toContain("Show personal fields on screens?");
    expect(dialog.textContent).toContain("Email is classified personal.");
    await view.unmount();
  });
});

describe("useRowsWidgetConsent", () => {
  it("makes any other widget as it is, without a check", async () => {
    const view = await mount();
    const clock = { type: "clock", title: null };
    let made: unknown;
    await view.run(async () => {
      made = await view.current().prepare(clock);
    });
    expect(made).toBe(clock);
    expect(probe.calls).toEqual([]);
  });

  it("asks for the personal fields the server and the catalogue name, and adds exactly those (#948)", async () => {
    const view = await mount();
    let made: unknown = "pending";
    await view.run(async () => {
      made = await view.current().prepare(rows(["id", "email"]));
    });
    expect(probe.calls).toHaveLength(1);
    expect(dialogText()).toBeNull();
    await view.run(() =>
      probe.calls[0]!.resolve({
        checked: true,
        columns: ["email"],
        fields: ["email"],
      }),
    );
    expect(dialogText()).toContain("Email is classified personal.");
    expect(made).toBe("pending");
    await answerDialog("Show on screens");
    expect(made).toEqual({
      ...rows(["id", "email"]),
      binding: { ...binding(["id", "email"]), personalFields: ["email"] },
    });
  });

  it("makes nothing on Cancel", async () => {
    const view = await mount();
    let made: unknown = "pending";
    await view.run(async () => {
      made = await view.current().prepare(rows(["email"]));
    });
    await view.run(() => probe.calls[0]!.resolve({ checked: true }));
    await answerDialog("Cancel");
    expect(made).toBeNull();
  });

  it("asks nothing for a widget that shows nothing personal", async () => {
    const view = await mount();
    let made: unknown = "pending";
    await view.run(async () => {
      made = await view.current().prepare(rows(["id", "amount"]));
    });
    await view.run(() => probe.calls[0]!.resolve({ checked: true }));
    expect(dialogText()).toBeNull();
    expect(made).toEqual(rows(["id", "amount"]));
  });

  it("makes the widget before its check stops counting: a save waiting for the count finds it (#1455)", async () => {
    const pending = pendingEdits();
    const view = await renderHook(
      () => useRowsWidgetConsent("ws", [], tables, []),
      undefined,
      {
        wrap: (node) => (
          <PendingEditsContext.Provider value={pending}>
            {node}
          </PendingEditsContext.Provider>
        ),
        show: (consent: Consent) => consent.dialog,
      },
    );
    hook = view;
    const made: unknown[] = [];
    const seenAtSettle: unknown[][] = [];
    pending.subscribe(() => {
      if (pending.count === 0) seenAtSettle.push([...made]);
    });
    await view.run(() =>
      view
        .current()
        .prepare(rows(["id", "amount"]), undefined, (widget) =>
          made.push(widget),
        ),
    );
    expect(pending.count).toBe(1);
    await view.run(() => probe.calls[0]!.resolve({ checked: true }));
    expect(seenAtSettle).toEqual([[rows(["id", "amount"])]]);
  });

  it("drops an answer that is no longer wanted when the server answers (#948 review)", async () => {
    const view = await mount();
    let wanted = true;
    let made: unknown = "pending";
    await view.run(async () => {
      made = await view.current().prepare(rows(["email"]), () => wanted);
    });
    wanted = false;
    await view.run(() =>
      probe.calls[0]!.resolve({
        checked: true,
        columns: ["email"],
        fields: ["email"],
      }),
    );
    expect(dialogText()).toBeNull();
    expect(made).toBeNull();
  });

  it("a refused source is not confirmed for a changed column list (#948)", () => {
    const document = (columns: string[]): StudioDocument =>
      ({
        slides: [
          {
            id: "s",
            widgets: [
              {
                type: "rows",
                id: "w",
                x: 0,
                y: 0,
                w: 6,
                h: 4,
                title: null,
                options: {},
                binding: binding(columns),
              },
            ],
          },
        ],
      }) as unknown as StudioDocument;
    const refused = {
      source: { table: { ref: TABLE } },
      columns: ["id", "email"],
    };
    expect(
      personalConfirmationApplies(document(["id", "email"]), "w", refused),
    ).toBe(true);
    // Another column list, or the same columns in another order.
    expect(
      personalConfirmationApplies(
        document(["id", "email", "amount"]),
        "w",
        refused,
      ),
    ).toBe(false);
    expect(
      personalConfirmationApplies(document(["email", "id"]), "w", refused),
    ).toBe(false);
    // Another source with the same field ids.
    expect(
      personalConfirmationApplies(document(["id", "email"]), "w", {
        ...refused,
        source: { table: { ref: TABLE, version: 2 } },
      }),
    ).toBe(false);
  });
});
