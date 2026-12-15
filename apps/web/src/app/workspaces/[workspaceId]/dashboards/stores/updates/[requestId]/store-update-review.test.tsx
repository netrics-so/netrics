// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  StoreTemplatePlan,
  StoreTemplateUpdate,
} from "@netrics/contracts";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { ApiError } from "@/lib/api";
import { webTranslator } from "@/lib/i18n/catalogs";
import { mountI18n, renderI18n } from "@/lib/i18n/test-render";
import { click, settle } from "@/test/interact";
import {
  accessibleDescription,
  accessibleName,
  allByRole,
  byRole,
  hasText,
  queryByRole,
} from "@/test/roles";
import {
  applyReviewed,
  missingDecisions,
  type Decisions,
  type StoreInstall,
} from "@/lib/store-updates";

import {
  ProgressView,
  ReviewView,
  StoreUpdateReview,
  confirmSwap,
  swapConfirmation,
  withChoice,
} from "./store-update-review";

// A case that fails before its unmount leaves nothing for the next one.
afterEach(() => {
  document.body.innerHTML = "";
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
}));

// What depends on the drafts: still loading, so nothing is published.
const readImpact = vi.hoisted(() => vi.fn(() => new Promise<never>(() => {})));
// The review's requests (the frame's cases set them).
const api = vi.hoisted(() => ({
  getStoreTemplatePlan: vi.fn(
    (..._: unknown[]): Promise<unknown> => new Promise<never>(() => {}),
  ),
  applyStoreTemplateUpdate: vi.fn(
    (..._: unknown[]): Promise<unknown> => new Promise<never>(() => {}),
  ),
  readStoreTemplateInstalls: vi.fn(
    (..._: unknown[]): Promise<unknown> => new Promise<never>(() => {}),
  ),
}));
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  readStoreTemplateDraftsImpact: readImpact,
  ...api,
}));

const W = "00000000-0000-4000-8000-000000000001";
const REQUEST = "00000000-0000-4000-8000-0000000000f1";
const MODEL = "00000000-0000-4000-8000-0000000000c1";
const PREP = "00000000-0000-4000-8000-0000000000c2";
const DASHBOARD = "00000000-0000-4000-8000-000000000010";
const BASIS = "a".repeat(64);

const measure = (name: string, op = "sum") => ({
  id: "downloads",
  name,
  kind: "aggregate",
  datasetId: "datasets[0]",
  aggregate: { id: "downloads", name, op, fieldId: "units" },
});
const plan: StoreTemplatePlan = {
  requestId: REQUEST,
  fromVersion: 1,
  toVersion: 2,
  basis: BASIS,
  summary: {
    measures: { added: 1, changed: 1, removed: 0 },
    steps: { added: 0, changed: 1, removed: 0 },
    widgets: { added: 1, changed: 0, removed: 1 },
    conflicts: 2,
    removals: 1,
  },
  records: [
    {
      key: "model:downloads",
      kind: "model",
      recordId: MODEL,
      name: "App downloads",
      hasUnpublishedDraft: true,
      items: [
        {
          ref: "model:downloads#measure:downloads",
          change: "changed",
          outcome: "template",
          original: measure("Downloads"),
          current: measure("Downloads"),
          next: measure("Downloads (v2)"),
        },
        {
          ref: "model:downloads#measure:downloads_avg",
          change: "added",
          outcome: "choose",
          reason: "reads_removed_dataset",
          dataset: "ref:preparation:append:downloads:0:0:output",
          next: measure("Average downloads", "avg"),
        },
        {
          ref: "model:downloads#settings:datasets",
          change: "changed",
          outcome: "scope",
          original: ["ref:a"],
          current: ["ref:a"],
          next: ["ref:b"],
        },
      ],
    },
    {
      key: "preparation:append:downloads:0:0",
      kind: "preparation",
      recordId: PREP,
      name: "Downloads, all stores",
      hasUnpublishedDraft: false,
      items: [],
    },
    {
      key: "preparation:source:x:downloads",
      kind: "preparation",
      recordId: PREP,
      name: "Apple downloads",
      hasUnpublishedDraft: false,
      items: [
        {
          ref: "preparation:source:x:downloads#step:calculate_store_name",
          change: "changed",
          outcome: "choose",
          original: { type: "calculate", name: "Store name" },
          current: { type: "calculate", name: "Store" },
          next: { type: "calculate", name: "Store name (v2)" },
        },
      ],
    },
    {
      key: "dashboard:portfolio",
      kind: "dashboard",
      recordId: DASHBOARD,
      name: "App portfolio",
      hasUnpublishedDraft: false,
      items: [
        {
          ref: "dashboard:portfolio#widget:ratings",
          change: "removed",
          outcome: "propose_removal",
          original: { type: "table", title: "Ratings", slide: "slide:0" },
          current: { type: "table", title: "Ratings", slide: "slide:0" },
        },
        {
          ref: "dashboard:portfolio#widget:summary",
          change: "added",
          outcome: "template",
          next: { type: "measure", title: "Summary", slide: "slide:0" },
        },
        {
          ref: "dashboard:portfolio#widget:custom:w1",
          change: "added",
          outcome: "customer",
          current: { type: "text", title: "My note", slide: "slide:0" },
        },
      ],
    },
  ],
};
const ASKED = [
  "model:downloads#measure:downloads_avg",
  "preparation:source:x:downloads#step:calculate_store_name",
  "dashboard:portfolio#widget:ratings",
];
const allDecided = {
  [ASKED[0]!]: "customer",
  [ASKED[1]!]: "template",
  [ASKED[2]!]: "keep",
} as const;

const update: StoreTemplateUpdate = {
  id: "00000000-0000-4000-8000-0000000000e1",
  requestId: REQUEST,
  fromVersion: 1,
  toVersion: 2,
  createdAt: "2026-11-14T10:00:00.000Z",
  drafts: [],
  dashboards: [],
};

const review = (
  props: Partial<Parameters<typeof ReviewView>[0]> = {},
  locale: "en" | "de" = "en",
) =>
  renderI18n(
    <ReviewView
      plan={plan}
      decisions={{}}
      onDecide={() => {}}
      onApply={() => {}}
      pending={false}
      notice={null}
      error={null}
      {...props}
    />,
    locale,
  );
/** The review as the install form renders it, holding its decisions. */
function Reviewing({
  initial = {},
  ...props
}: Partial<Parameters<typeof ReviewView>[0]> & { initial?: Decisions }) {
  const [decisions, setDecisions] = useState<Decisions>(initial);
  return (
    <ReviewView
      plan={plan}
      decisions={decisions}
      onDecide={(ref, choice) =>
        setDecisions((current) => withChoice(current, ref, choice))
      }
      onApply={() => {}}
      pending={false}
      notice={null}
      error={null}
      {...props}
    />
  );
}

describe("reviewing a store-template update (11E)", () => {
  it("Apply as drafts is disabled with its reason while a decision is missing and the issue list links to each missing item", async () => {
    expect(missingDecisions(plan, {})).toEqual(ASKED);
    expect(
      missingDecisions(plan, { ...allDecided, [ASKED[2]!]: "template" }),
    ).toEqual([ASKED[2]]);
    expect(missingDecisions(plan, allDecided)).toEqual([]);

    const onApply = vi.fn();
    const view = await mountI18n(<Reviewing onApply={onApply} />);
    // Nothing is chosen for the customer.
    expect(
      allByRole("radio").filter(
        (radio) => radio.getAttribute("aria-checked") === "true",
      ),
    ).toEqual([]);
    const apply = byRole("button", "Apply as drafts");
    expect(apply.getAttribute("aria-disabled")).toBe("true");
    expect(accessibleDescription(apply)).toContain(
      "Decide on 3 more items first.",
    );
    expect(hasText("0 of 3 decided")).toBe(true);
    // "Before you continue" names each item without a decision, with its
    // record, each a link to its radio group.
    const issues = byRole("group", "Before you continue");
    const links = allByRole("link", undefined, issues);
    expect(links).toHaveLength(3);
    const groups = links.map((link) =>
      document.getElementById(link.getAttribute("href")!.slice(1))!,
    );
    expect(groups.map((group) => group.getAttribute("role"))).toEqual([
      "radiogroup",
      "radiogroup",
      "radiogroup",
    ]);
    expect(links.map((link) => link.textContent)).toEqual(
      ["App downloads", "Apple downloads", "App portfolio"].map(
        (record, index) =>
          `Choose what happens to ${accessibleName(groups[index]!)} in ${record}.`,
      ),
    );
    await click(links[2]!);
    expect(document.activeElement?.closest('[role="radiogroup"]')).toBe(
      groups[2],
    );
    // A click on the disabled button applies nothing.
    await click(apply);
    expect(onApply).not.toHaveBeenCalled();

    await click(byRole("radio", "Keep mine", groups[0]));
    await click(byRole("radio", "Use the template’s version", groups[1]));
    await click(byRole("radio", "Keep", groups[2]));
    expect(hasText("3 of 3 decided")).toBe(true);
    expect(queryByRole("group", "Before you continue")).toBeNull();
    // The button is drawn anew once it has no reason to give.
    const ready = byRole("button", "Apply as drafts");
    expect(ready.getAttribute("aria-disabled")).toBeNull();
    await click(ready);
    expect(onApply).toHaveBeenCalledOnce();
    await view.unmount();
  });

  it("groups the items and says why the customer is asked", async () => {
    const view = await mountI18n(<Reviewing />);
    for (const group of ["Your choice", "Proposed for removal"])
      expect(allByRole("heading", group).length).toBeGreaterThan(0);
    // Item text from the value: names, kinds, aggregations; never JSON.
    const step = byRole("radiogroup", "Calculate a column · Store name (v2)");
    expect(
      allByRole("radio", undefined, step).map((radio) => accessibleName(radio)),
    ).toEqual(["Use the template’s version", "Keep mine"]);
    // Each side's version under its answer, labelled.
    expect(
      allByRole("radio", undefined, step).map((radio) =>
        accessibleDescription(radio),
      ),
    ).toEqual([
      "Template: Calculate a column · Store name (v2)",
      "Yours: Calculate a column · Store",
    ]);
    const removal = byRole("radiogroup", "Widget Ratings · Table");
    expect(
      allByRole("radio", undefined, removal).map((radio) =>
        accessibleName(radio),
      ),
    ).toEqual(["Remove", "Keep"]);
    expect(hasText("{&quot;")).toBe(false);
    expect(hasText("ref:")).toBe(false);
    // Why: the measure brings back data the customer removed; each group
    // is described by it.
    expect(
      accessibleDescription(byRole("radiogroup", /^Measure Average downloads/)),
    ).toBe(
      "Taking the template’s version brings back Downloads, all stores, which you removed from these measures.",
    );
    expect(accessibleDescription(step)).toBe(
      "You and the template both changed this.",
    );
    // Why it is asked stands above the answers, read before choosing.
    const why = document.getElementById(
      step.getAttribute("aria-describedby")!,
    )!;
    expect(
      why.compareDocumentPosition(step) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(accessibleDescription(removal)).toContain(
      "The new template no longer has this.",
    );
    // The details: what the template changes and what is kept from you.
    const details = byRole("button", "Show the changes in detail (2)");
    expect(details.closest("details")?.open).toBe(false);
    const inDetails = details.closest("details")!;
    expect(byRole("heading", "From the template", inDetails)).toBeTruthy();
    expect(byRole("heading", "Kept from you", inDetails)).toBeTruthy();
    expect(hasText("Widget My note · Text", inDetails)).toBe(true);
    expect(
      hasText(
        "Measure Downloads (v2) · Sum · changed",
        byRole("button", "Show the changes in detail (1)").closest("details")!,
      ),
    ).toBe(true);
    // Scope parts are only counted, and the unpublished draft is noted.
    expect(hasText("1 part follows your app selection")).toBe(true);
    expect(hasText("Includes your unpublished changes")).toBe(true);
    expect(
      hasText(
        "1 measure changed, 1 added · 1 step changed · 1 widget added, 1 removed · 2 need your choice · 1 proposed for removal",
      ),
    ).toBe(true);
    // One record without anything to show is left out.
    expect(hasText("Downloads, all stores")).toBe(true); // named by the why
    expect(allByRole("heading", "Downloads, all stores")).toEqual([]);
    await view.unmount();
  });

  it("sends the chosen decisions with the plan basis", async () => {
    const apply = vi.fn(async () => update);
    const reload = vi.fn(async () => plan);
    const result = await applyReviewed(
      plan,
      // A stray choice for an item nobody asked about is not sent.
      { ...allDecided, "model:downloads#measure:downloads": "customer" },
      { apply, reload },
    );
    expect(result).toEqual({ kind: "applied", update });
    expect(apply).toHaveBeenCalledWith({
      basis: BASIS,
      decisions: [
        { ref: ASKED[0], choice: "customer" },
        { ref: ASKED[1], choice: "template" },
        { ref: ASKED[2], choice: "keep" },
      ],
    });
    expect(reload).not.toHaveBeenCalled();
  });

  it("reloads the plan when it changed", async () => {
    const changed: StoreTemplatePlan = {
      ...plan,
      basis: "b".repeat(64),
      records: plan.records.map((record) =>
        record.key !== "preparation:source:x:downloads"
          ? record
          : {
              ...record,
              items: record.items.map((item) => ({
                ...item,
                current: { type: "calculate", name: "Store, edited again" },
              })),
            },
      ),
    };
    const apply = vi.fn(async () => {
      throw new ApiError(409, "store_update_stale");
    });
    const result = await applyReviewed(plan, allDecided, {
      apply,
      reload: async () => changed,
    });
    // The choice made on a value that changed is asked again.
    expect(result).toEqual({
      kind: "reloaded",
      plan: changed,
      decisions: { [ASKED[0]!]: "customer", [ASKED[2]!]: "keep" },
    });
    expect(review({ notice: "reloaded" })).toContain(
      "The update changed since you opened it, so the review was reloaded.",
    );
    // Other failures are not swallowed.
    await expect(
      applyReviewed(plan, allDecided, {
        apply: async () => {
          throw new ApiError(409, "store_update_open");
        },
        reload: async () => changed,
      }),
    ).rejects.toThrow("store_update_open");
  });

  it("renders the review in German", () => {
    const html = review({}, "de");
    expect(html).toContain("Deine Entscheidung");
    expect(html).toContain("Zum Entfernen vorgeschlagen");
    expect(html).toContain("Aus der Vorlage");
    expect(html).toContain("Von dir behalten");
    expect(html).toContain("Version der Vorlage übernehmen");
    expect(html).toContain("Meine behalten");
    expect(html).toContain("Als Entwürfe anwenden");
    expect(html).toContain("Kennzahl Downloads (v2) · Summe");
    expect(html).toContain("0 von 3 entschieden");
    expect(html).toContain("Enthält deine unveröffentlichten Änderungen");
  });
});

const ORIGINAL = DASHBOARD;
const COPY = "00000000-0000-4000-8000-000000000011";
const LOBBY = "00000000-0000-4000-8000-000000000041";
const KITCHEN = "00000000-0000-4000-8000-000000000042";
const entry = (
  overrides: Partial<StoreTemplateUpdate["dashboards"][number]> = {},
) => ({
  key: "dashboard:portfolio",
  originalId: ORIGINAL,
  copyId: null,
  swappedAt: null,
  swappedBackAt: null,
  ready: false,
  ...overrides,
});
const applied = (
  overrides: Partial<StoreTemplateUpdate> = {},
): StoreTemplateUpdate => ({
  ...update,
  drafts: [
    {
      key: "model:downloads",
      kind: "model",
      recordId: MODEL,
      name: "App downloads",
      version: 2,
      published: false,
      stale: false,
    },
  ],
  dashboards: [entry()],
  ...overrides,
});
const noActions = {
  publishAll: () => {},
  copy: () => {},
  swap: () => {},
  swapBack: () => {},
  close: () => {},
  refresh: () => {},
  ask: async () => true,
};
const screens = [
  { id: LOBBY, name: "Lobby", dashboardId: ORIGINAL, revokedAt: null },
  { id: KITCHEN, name: "Kitchen", dashboardId: ORIGINAL, revokedAt: null },
  {
    id: "00000000-0000-4000-8000-000000000043",
    name: "Old hall",
    dashboardId: ORIGINAL,
    revokedAt: "2026-11-01T00:00:00.000Z",
  },
];
const progress = (
  props: Partial<Parameters<typeof ProgressView>[0]> = {},
  locale: "en" | "de" = "en",
) =>
  renderI18n(
    <ProgressView
      workspaceId={W}
      update={applied()}
      screens={screens}
      dashboardNames={{ [ORIGINAL]: "App portfolio" }}
      canCopy
      canSwap
      pending={null}
      problem={null}
      actions={noActions}
      closable
      {...props}
    />,
    locale,
  );
const buttonOf = (html: string, label: string) =>
  html.slice(html.lastIndexOf("<button", html.indexOf(label)));

describe("publishing, copying and swapping an update (11E)", () => {
  it.each(["en", "de"] as const)(
    "keeps the copy step disabled until every draft is published (%s)",
    (locale) => {
      const create =
        locale === "en"
          ? "Create the updated dashboard</button>"
          : "Aktualisiertes Dashboard erstellen</button>";
      const waiting = progress({}, locale);
      expect(buttonOf(waiting, create)).toMatch(/^<button[^>]*disabled/);
      expect(waiting).toContain(
        locale === "en"
          ? "Publish every draft first"
          : "Veröffentliche zuerst alle Entwürfe",
      );
      // Each draft links to its editor in data settings.
      expect(waiting).toContain(`href="/workspaces/${W}/data?model=${MODEL}"`);
      expect(waiting).toMatch(/aria-current="step"[^>]*>.*2<\/span>/s);
      const published = progress(
        {
          update: applied({
            drafts: [{ ...applied().drafts[0]!, published: true }],
            dashboards: [entry({ ready: true })],
          }),
        },
        locale,
      );
      expect(buttonOf(published, create)).not.toMatch(/^<button[^>]*disabled/);
      expect(published).not.toContain(`data?model=`);
      // Without dashboards:create the button is not offered.
      expect(
        progress(
          {
            canCopy: false,
            update: applied({ dashboards: [entry({ ready: true })] }),
          },
          locale,
        ),
      ).not.toContain(create);
    },
  );

  it.each(["en", "de"] as const)(
    "lists the screens a swap would move and those it cannot (%s)",
    (locale) => {
      const copied = applied({
        drafts: [],
        dashboards: [entry({ copyId: COPY })],
      });
      const html = progress({ update: copied }, locale);
      expect(html).toContain(
        locale === "en"
          ? "Moves 2 screens: Lobby and Kitchen"
          : "Verschiebt 2 Bildschirme: Lobby und Kitchen",
      );
      expect(html).not.toContain("Old hall");
      expect(html).toContain(
        `href="/workspaces/${W}/dashboards/${COPY}/studio"`,
      );
      const refused = progress(
        {
          update: copied,
          problem: {
            key: "dashboard:portfolio",
            action: "swap",
            names: [],
            error: new ApiError(409, "device_scope_not_applicable", {
              devices: [
                {
                  id: LOBBY,
                  name: "Lobby",
                  code: "device_scope_filter_unknown",
                },
              ],
            }),
          },
        },
        locale,
      );
      expect(refused).toContain(
        locale === "en"
          ? "No screen moved: Lobby has a fixed scope the updated dashboard can’t show."
          : "Kein Bildschirm wurde verschoben: Lobby hat einen festen Bereich, den das aktualisierte Dashboard nicht zeigen kann.",
      );
      // Moving screens needs devices:manage.
      expect(progress({ update: copied, canSwap: false }, locale)).toContain(
        locale === "en"
          ? "A workspace admin or owner can move screens."
          : "Ein Admin oder Inhaber des Workspaces kann Bildschirme verschieben.",
      );
    },
  );

  it.each(["en", "de"] as const)(
    "offers switching back after a swap (%s)",
    (locale) => {
      const swapped = applied({
        drafts: [],
        dashboards: [
          entry({ copyId: COPY, swappedAt: "2026-11-14T11:00:00.000Z" }),
        ],
      });
      const html = progress({ update: swapped, closable: false }, locale);
      expect(html).toContain(
        locale === "en" ? "Switch back</button>" : "Zurückwechseln</button>",
      );
      expect(html).toContain(
        locale === "en" ? "Update finished." : "Update abgeschlossen.",
      );
      // Every step is done.
      expect(html).not.toContain('aria-current="step"');
      const back = progress(
        {
          update: {
            ...swapped,
            dashboards: [
              {
                ...swapped.dashboards[0]!,
                swappedBackAt: "2026-11-14T12:00:00.000Z",
              },
            ],
          },
          closable: false,
          previous: true,
        },
        locale,
      );
      expect(back).toContain(
        locale === "en"
          ? "Use the updated dashboard again</button>"
          : "Aktualisiertes Dashboard wieder nutzen</button>",
      );
    },
  );

  it.each(["en", "de"] as const)(
    "asks to publish again a draft published before its inputs, with its link (%s)",
    (locale) => {
      const html = progress(
        {
          update: applied({
            drafts: [
              { ...applied().drafts[0]!, published: false, stale: true },
            ],
            dashboards: [entry({ ready: false })],
          }),
        },
        locale,
      );
      expect(html).toContain(
        locale === "en" ? "Needs publishing again" : "Erneut veröffentlichen",
      );
      expect(html).toContain(`href="/workspaces/${W}/data?model=${MODEL}"`);
      expect(
        buttonOf(
          html,
          locale === "en"
            ? "Create the updated dashboard</button>"
            : "Aktualisiertes Dashboard erstellen</button>",
        ),
      ).toMatch(/^<button[^>]*disabled/);
    },
  );
  it("offers to discard copy edits and to recreate a copy of a changed original", () => {
    const copied = applied({
      drafts: [],
      dashboards: [entry({ copyId: COPY })],
    });
    expect(
      progress({
        update: copied,
        problem: {
          key: "dashboard:portfolio",
          action: "copy",
          names: [],
          error: new ApiError(409, "store_update_copy_edited"),
        },
      }),
    ).toContain("Discard my edits to the copy and create it again</button>");
    expect(
      progress({
        update: copied,
        problem: {
          key: "dashboard:portfolio",
          action: "swap",
          names: [],
          error: new ApiError(409, "store_update_original_changed"),
        },
      }),
    ).toContain("Create the copy again</button>");
    expect(
      progress({
        update: copied,
        problem: {
          key: "dashboard:portfolio",
          action: "copy",
          names: ["Ratings"],
          error: new ApiError(409, "store_update_unmergeable"),
        },
      }),
    ).toContain("can’t be made with these widgets: Ratings.");
  });

  it("explains installs updates are not available for", () => {
    const install: StoreInstall = {
      requestId: REQUEST,
      name: "App portfolio",
      templateVersion: 1,
      latestVersion: 2,
      newerVersion: true,
      updateAvailable: true,
      summary: null,
      error: "store_template_baseline_unavailable",
      dashboardIds: [ORIGINAL],
      modelIds: [],
      preparationIds: [],
      openUpdate: null,
      lastUpdate: null,
    };
    const html = renderI18n(
      <StoreUpdateReview
        workspaceId={W}
        install={install}
        screens={null}
        dashboardNames={{}}
        canCopy
        canSwap
      />,
    );
    expect(html).toContain("Updates aren’t available for this dashboard");
    expect(html).toContain("It was set up before templates had versions");
    expect(html).not.toContain("Apply as drafts");
  });
});

describe("fix round 1 (#602 review)", () => {
  const en = webTranslator("en", "storeUpdate"),
    de = webTranslator("de", "storeUpdate");

  it("asks before moving screens, naming them (en, de)", () => {
    expect(swapConfirmation(en, "swap", ["Lobby", "Kitchen"], "en")).toBe(
      "Move 2 screens (Lobby and Kitchen) to the updated dashboard? The original is archived, and you can switch back.",
    );
    expect(swapConfirmation(en, "swap", [], "en")).toBe(
      "Use the updated dashboard? No screen shows the original yet. The original is archived, and you can switch back.",
    );
    expect(swapConfirmation(en, "swapBack", ["Lobby"], "en")).toBe(
      "Move 1 screen (Lobby) back to your original? The updated copy is archived, and you can use it again.",
    );
    expect(swapConfirmation(de, "swap", ["Lobby", "Küche"], "de")).toBe(
      "2 Bildschirme (Lobby und Küche) auf das aktualisierte Dashboard verschieben? Das Original wird archiviert, und du kannst zurückwechseln.",
    );
    expect(swapConfirmation(de, "swapBack", ["Lobby"], "de")).toBe(
      "1 Bildschirm (Lobby) zurück auf dein Original verschieben? Die aktualisierte Kopie wird archiviert, und du kannst sie wieder nutzen.",
    );
  });

  it.each([
    ["en", "copy", "Updated copy created. Compare it in Studio next."],
    ["en", "swap", "Screens moved to the updated dashboard."],
    ["en", "swapBack", "Screens moved back to your original."],
    ["de", "swap", "Bildschirme auf das aktualisierte Dashboard verschoben."],
  ] as const)(
    "announces what succeeded in a status line (%s, %s)",
    (locale, done, text) => {
      const html = progress({ announcement: done }, locale);
      expect(html).toMatch(
        new RegExp(
          `<p[^>]*role="status"[^>]*>${text.replace(/\./g, "\\.")}</p>`,
        ),
      );
      // The progress can take focus for the announcement.
      expect(html).toContain('tabindex="-1"');
    },
  );

  it("shows an earlier swapped update with switch back while a new one is reviewed", () => {
    const install: StoreInstall = {
      requestId: REQUEST,
      name: "App portfolio",
      templateVersion: 2,
      latestVersion: 3,
      newerVersion: true,
      updateAvailable: true,
      summary: plan.summary,
      error: null,
      dashboardIds: [COPY],
      modelIds: [],
      preparationIds: [],
      openUpdate: null,
      lastUpdate: applied({
        drafts: [],
        dashboards: [
          entry({ copyId: COPY, swappedAt: "2026-11-14T11:00:00.000Z" }),
        ],
      }),
    };
    const html = renderI18n(
      <StoreUpdateReview
        workspaceId={W}
        install={install}
        screens={null}
        dashboardNames={{}}
        canCopy
        canSwap
      />,
    );
    expect(html).toContain("Switch back</button>");
    expect(html).toContain("Loading the update…");
  });

  it("offers to stop the update when the copy cannot be made", () => {
    const html = progress({
      update: applied({ drafts: [], dashboards: [entry({ ready: true })] }),
      problem: {
        key: "dashboard:portfolio",
        action: "copy",
        names: ["Ratings"],
        error: new ApiError(409, "store_update_unmergeable"),
      },
    });
    const alert = html.slice(html.indexOf("can’t be made with these widgets"));
    expect(alert.slice(0, alert.indexOf("</section>"))).toContain(
      "Stop this update</button>",
    );
  });
});

describe("fix round 2 (#602 review)", () => {
  const en = webTranslator("en", "storeUpdate"),
    de = webTranslator("de", "storeUpdate");

  it("asks without a count when the screens cannot be listed (en, de)", () => {
    expect(swapConfirmation(en, "swap", null, "en")).toBe(
      "Move every screen that shows the original to the updated dashboard? The original is archived, and you can switch back.",
    );
    expect(swapConfirmation(en, "swapBack", null, "en")).toBe(
      "Move every screen that shows the updated copy back to your original? The updated copy is archived, and you can use it again.",
    );
    expect(swapConfirmation(de, "swap", null, "de")).toBe(
      "Alle Bildschirme, die das Original zeigen, auf das aktualisierte Dashboard verschieben? Das Original wird archiviert, und du kannst zurückwechseln.",
    );
    expect(swapConfirmation(de, "swapBack", null, "de")).not.toContain("0");
  });

  it("moves nothing when the question is cancelled", async () => {
    const swap = vi.fn(),
      swapBack = vi.fn();
    const cancel = vi.fn(async () => false);
    const copied = entry({ copyId: COPY });
    // Asked in the app's dialog (#625), never with window.confirm.
    const actions = { ...noActions, swap, swapBack, ask: cancel };
    await expect(
      confirmSwap("swap", copied, screens, en, "en", actions),
    ).resolves.toBe(false);
    expect(cancel).toHaveBeenCalledWith({
      title: "Use the updated dashboard?",
      text: "Move 2 screens (Lobby and Kitchen) to the updated dashboard? The original is archived, and you can switch back.",
      confirm: "Use it on my screens",
      cancel: "Cancel",
    });
    await expect(
      confirmSwap("swapBack", copied, null, en, "en", actions),
    ).resolves.toBe(false);
    expect(cancel).toHaveBeenLastCalledWith(
      expect.objectContaining({
        title: "Switch back to your original?",
        confirm: "Switch back",
      }),
    );
    expect(swap).not.toHaveBeenCalled();
    expect(swapBack).not.toHaveBeenCalled();
    await expect(
      confirmSwap("swap", copied, screens, en, "en", {
        ...actions,
        ask: async () => true,
      }),
    ).resolves.toBe(true);
    expect(swap).toHaveBeenCalledWith("dashboard:portfolio");
  });

  it("keeps an empty status line ready before anything succeeded", () => {
    expect(progress()).toMatch(/<p[^>]*role="status"[^>]*><\/p>/);
  });

  it("links an archived copy read-only after switching back", () => {
    const html = progress({
      update: applied({
        drafts: [],
        dashboards: [
          entry({
            copyId: COPY,
            swappedAt: "2026-11-14T11:00:00.000Z",
            swappedBackAt: "2026-11-14T12:00:00.000Z",
          }),
        ],
      }),
      previous: true,
      closable: false,
    });
    expect(html).not.toContain(`/dashboards/${COPY}/studio`);
    expect(html).toContain(
      `href="/workspaces/${W}/dashboards/${COPY}">View the archived updated copy</a>`,
    );
  });
});

describe("template update review in customer language (#625)", () => {
  const steps = (
    names: [string, string][],
    outcome: "template" | "customer" = "template",
  ) =>
    names.map(([type, name], index) => ({
      ref: `preparation:source:x:ratings#step:s${index}`,
      change: "added" as const,
      outcome,
      next: { type, name },
      current: outcome === "customer" ? { type, name } : undefined,
    }));
  const ratings: StoreTemplatePlan = {
    ...plan,
    records: [
      {
        key: "preparation:source:x:ratings",
        kind: "preparation",
        recordId: PREP,
        name: "Ratings",
        hasUnpublishedDraft: false,
        items: [
          ...steps([
            ["calculate", "Rating country"],
            ["calculate", "Rating country"],
            ["calculate", "Store"],
            ["filter", "Only rated"],
          ]),
          ...steps([["rename", "My names"]], "customer").map((item) => ({
            ...item,
            ref: item.ref + "_mine",
          })),
        ],
      },
    ],
  };

  it("summarises each record and keeps the item list behind a disclosure (en)", async () => {
    const view = await mountI18n(<Reviewing plan={ratings} />);
    const card = byRole("heading", "Ratings").closest("section")!;
    expect(
      hasText(
        "From the template: 3 new columns and 1 new processing step",
        card,
      ),
    ).toBe(true);
    expect(hasText("Your own change stays as it is.", card)).toBe(true);
    const summary = byRole("button", "Show the changes in detail (5)", card);
    const details = summary.closest("details")!;
    expect(details.open).toBe(false);
    // A line that reads the same is listed once, with how often.
    const lines = allByRole("listitem", undefined, details).map(
      (item) => item.textContent,
    );
    expect(
      lines.filter((line) =>
        line?.startsWith("Calculate a column · Rating country · added"),
      ),
    ).toEqual(["Calculate a column · Rating country · added ×2"]);
    // The items only behind the disclosure.
    expect(card.textContent!.replace(details.textContent!, "")).not.toContain(
      "Calculate a column",
    );
    await view.unmount();
  });

  it("a record without decisions shows no radio group", async () => {
    const view = await mountI18n(<Reviewing plan={ratings} />);
    const card = byRole("heading", "Ratings").closest("section")!;
    expect(card.querySelector('[role="radiogroup"]')).toBeNull();
    expect(allByRole("radiogroup")).toEqual([]);
    // Nothing to decide: Apply is enabled, no "Before you continue".
    expect(hasText("Nothing needs your choice.")).toBe(true);
    expect(queryByRole("group", "Before you continue")).toBeNull();
    expect(
      byRole("button", "Apply as drafts").getAttribute("aria-disabled"),
    ).toBeNull();
    await view.unmount();
  });

  it("summarises each record in German", () => {
    const html = review({ plan: ratings }, "de");
    expect(html).toContain(
      "Aus der Vorlage: 3 neue Spalten und 1 neuer Verarbeitungsschritt",
    );
    expect(html).toContain("Deine eigene Änderung bleibt erhalten.");
    expect(html).toContain("Änderungen im Detail anzeigen (5)");
  });

  it("asks in the app's dialog, with the question and both answers", async () => {
    const view = await mountI18n(
      <ConfirmDialog
        question={{
          title: "Stop this update?",
          text: "Its data drafts stay as normal drafts.",
          confirm: "Stop this update",
          cancel: "Cancel",
        }}
        onConfirm={() => {}}
        onCancel={() => {}}
      />,
    );
    // In a portal: the open dialog is in the document.
    const dialog = document.querySelector<HTMLElement>('[data-slot="modal"]')!;
    expect(dialog.getAttribute("role")).toBe("dialog");
    expect(dialog.querySelector("h2")?.textContent).toBe("Stop this update?");
    expect(dialog.textContent).toContain(
      "Its data drafts stay as normal drafts.",
    );
    const buttons = [...dialog.querySelectorAll("button")];
    expect(
      buttons.find((b) => b.textContent === "Stop this update")?.dataset
        .variant,
    ).toBe("primary");
    expect(buttons.some((b) => b.textContent === "Cancel")).toBe(true);
    await view.unmount();
  });
});

describe("fewer steps for an update (#783)", () => {
  const install = (values: Partial<StoreInstall>): StoreInstall => ({
    requestId: REQUEST,
    name: "App portfolio",
    templateVersion: 5,
    latestVersion: 5,
    newerVersion: true,
    updateAvailable: false,
    summary: null,
    error: null,
    dashboardIds: [ORIGINAL],
    modelIds: [],
    preparationIds: [],
    openUpdate: null,
    lastUpdate: null,
    ...values,
  });
  const page = (value: StoreInstall, canPublish = true) =>
    renderI18n(
      <StoreUpdateReview
        workspaceId={W}
        install={value}
        screens={null}
        dashboardNames={{}}
        canCopy
        canSwap
        canPublish={canPublish}
      />,
    );

  it("names the applied update's versions, never “5 → 5”", () => {
    // Applied: the install's own version moved on, its dashboard did not.
    const open = applied({ fromVersion: 4, toVersion: 5 });
    const html = page(install({ openUpdate: open, lastUpdate: open }));
    expect(html).toContain("Template version 4 → 5");
    expect(html).not.toContain("5 → 5");
  });

  it("keeps the previous update's finished steps behind a disclosure above the new review", async () => {
    const view = await mountI18n(
      <StoreUpdateReview
        workspaceId={W}
        install={install({
          templateVersion: 2,
          latestVersion: 3,
          updateAvailable: true,
          summary: plan.summary,
          lastUpdate: applied({
            drafts: [],
            dashboards: [
              entry({ copyId: COPY, swappedAt: "2026-11-14T11:00:00.000Z" }),
            ],
          }),
        })}
        screens={null}
        dashboardNames={{}}
        canCopy
        canSwap
      />,
    );
    const previous = byRole(
      "button",
      "Previous update: switch back or use it again",
    ).closest("details")!;
    expect(previous.open).toBe(false);
    // Its steps only inside the disclosure, above the review.
    expect(byRole("button", "Switch back", previous)).toBeTruthy();
    const review = byRole("heading", "Review the changes");
    expect(
      previous.compareDocumentPosition(review) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(hasText("Loading the update…")).toBe(true);
    await view.unmount();
  });

  it("offers to publish every draft in order, for those who may publish", () => {
    const button = 'class="primary">Publish all in order</button>';
    expect(progress({ canPublish: true })).toContain(button);
    expect(progress({ canPublish: false })).not.toContain(button);
    // A finished or stopped update publishes nothing from here.
    expect(progress({ canPublish: true, closable: false })).not.toContain(
      button,
    );
    expect(progress({ canPublish: true }, "de")).toContain(
      "Alle der Reihe nach veröffentlichen",
    );
  });

  it("asks before publishing all, in a dialog named by the publish title", async () => {
    const open = applied();
    const view = await mountI18n(
      <StoreUpdateReview
        workspaceId={W}
        install={install({ openUpdate: open, lastUpdate: open })}
        screens={null}
        dashboardNames={{}}
        canCopy
        canSwap
        canPublish
      />,
    );
    await click(byRole("button", "Publish all in order"));
    const dialog = byRole("dialog", "Publish the draft of this update?");
    expect(readImpact).toHaveBeenCalledOnce();
    // Publish waits for what depends on the drafts (#783).
    const publish = byRole("button", "Publish", dialog);
    expect(
      (publish as HTMLButtonElement).disabled ||
        publish.getAttribute("aria-disabled") === "true",
    ).toBe(true);
    await click(byRole("button", "Cancel", dialog));
    expect(queryByRole("dialog")).toBeNull();
    await view.unmount();
  });

  it("says where publishing stopped, with the way to the draft", () => {
    const html = progress({
      canPublish: true,
      publishFailure: {
        key: "model:downloads",
        kind: "model",
        recordId: MODEL,
        name: "App downloads",
        error: "data_source_not_found",
      },
    });
    expect(html).toContain("Stopped at App downloads:");
    expect(html).toContain(`data?model=${MODEL}`);
  });

  it.each([
    ["en", "It was edited after you confirmed publishing it"],
    [
      "de",
      "Es wurde bearbeitet, nachdem du das Veröffentlichen bestätigt hast",
    ],
  ] as const)(
    "says a draft edited after the confirmation was not published (%s)",
    (locale, text) => {
      const html = progress(
        {
          canPublish: true,
          publishFailure: {
            key: "model:downloads",
            kind: "model",
            recordId: MODEL,
            name: "App downloads",
            error: "store_update_draft_changed",
          },
        },
        locale,
      );
      expect(html).toContain(text);
    },
  );

  /** A dashboard record whose old slide goes, with two of its widgets. */
  const slidePlan: StoreTemplatePlan = {
    ...plan,
    records: [
      {
        key: "dashboard:portfolio",
        kind: "dashboard",
        recordId: DASHBOARD,
        name: "App portfolio",
        hasUnpublishedDraft: false,
        items: [
          {
            ref: "dashboard:portfolio#slide:app:a",
            change: "removed",
            outcome: "propose_removal",
            original: { name: "Old app" },
            current: { name: "Old app" },
          },
          ...["Downloads", "Ratings"].map((title) => ({
            ref: `dashboard:portfolio#widget:app:a:${title}`,
            change: "removed" as const,
            outcome: "propose_removal" as const,
            original: { slide: "slide:app:a", type: "measure", title },
            current: { slide: "slide:app:a", type: "measure", title },
          })),
          {
            ref: "dashboard:portfolio#widget:clock",
            change: "removed",
            outcome: "propose_removal",
            original: { slide: "slide:0", type: "clock", title: "Clock" },
            current: { slide: "slide:0", type: "clock", title: "Clock" },
          },
        ],
      },
    ],
  };

  it("decides a slide's widgets with the slide, and offers all at once", async () => {
    const view = await mountI18n(<Reviewing plan={slidePlan} />);
    // The slide and the clock elsewhere: two decisions, not four.
    expect(hasText("0 of 2 decided")).toBe(true);
    expect(allByRole("radiogroup")).toHaveLength(2);
    expect(allByRole("radio")).toHaveLength(4);
    expect(
      accessibleDescription(byRole("radiogroup", "Slide Old app")),
    ).toContain(
      "Decided with its 2 widgets: Widget Downloads · Measure and Widget Ratings · Measure",
    );
    const bulk = byRole("group", "2 parts proposed for removal");
    expect(byRole("button", "Remove all suggested", bulk)).toBeTruthy();
    expect(byRole("button", "Keep all", bulk)).toBeTruthy();
    await view.unmount();
    // Decided together: the slide's choice counts once it covers its
    // widgets too.
    const slideOnly = await mountI18n(
      <Reviewing
        plan={slidePlan}
        initial={{ "dashboard:portfolio#slide:app:a": "remove" }}
      />,
    );
    expect(hasText("0 of 2 decided")).toBe(true);
    await slideOnly.unmount();
    const together = await mountI18n(
      <Reviewing
        plan={slidePlan}
        initial={Object.fromEntries(
          slidePlan.records[0]!.items.map((item) => [item.ref, "keep"]),
        )}
      />,
    );
    expect(hasText("2 of 2 decided")).toBe(true);
    await together.unmount();
    expect(review({ plan: slidePlan }, "de")).toContain(
      "Alle vorgeschlagenen entfernen",
    );
  });

  it("Keep all answers every suggested removal", async () => {
    const decided: Decisions[] = [];
    function Watched() {
      const [decisions, setDecisions] = useState<Decisions>({});
      decided.push(decisions);
      return (
        <ReviewView
          plan={slidePlan}
          decisions={decisions}
          onDecide={(ref, choice) =>
            setDecisions((current) => withChoice(current, ref, choice))
          }
          onApply={() => {}}
          pending={false}
          notice={null}
          error={null}
        />
      );
    }
    const view = await mountI18n(<Watched />);
    await click(byRole("button", "Keep all"));
    // Every item proposed for removal, the slide's widgets included.
    expect(decided.at(-1)).toEqual(
      Object.fromEntries(
        slidePlan.records[0]!.items.map((item) => [item.ref, "keep"]),
      ),
    );
    for (const group of allByRole("radiogroup"))
      expect(byRole("radio", "Keep", group).getAttribute("aria-checked")).toBe(
        "true",
      );
    expect(hasText("2 of 2 decided")).toBe(true);
    expect(queryByRole("group", "Before you continue")).toBeNull();
    await click(byRole("button", "Remove all suggested"));
    for (const group of allByRole("radiogroup"))
      expect(
        byRole("radio", "Remove", group).getAttribute("aria-checked"),
      ).toBe("true");
    await view.unmount();
  });
});

describe("the update's frame: a Stepper of server state, no ?step= (Task 27)", () => {
  const reviewing: StoreInstall = {
    requestId: REQUEST,
    name: "App portfolio",
    templateVersion: 1,
    latestVersion: 2,
    newerVersion: true,
    updateAvailable: true,
    summary: plan.summary,
    error: null,
    dashboardIds: [ORIGINAL],
    modelIds: [MODEL],
    preparationIds: [],
    openUpdate: null,
    lastUpdate: null,
  };
  const frame = () => (
    <StoreUpdateReview
      workspaceId={W}
      install={reviewing}
      screens={null}
      dashboardNames={{}}
      canCopy
      canSwap
    />
  );
  const stepper = () => byRole("navigation", "Update steps");
  const currentStep = () =>
    stepper().querySelector('[aria-current="step"]')?.textContent ?? "";

  it("marks Review current, its steps no links, and the URL has no step parameter after Apply as drafts", async () => {
    const applying = applied();
    api.getStoreTemplatePlan.mockResolvedValue(plan);
    api.applyStoreTemplateUpdate.mockResolvedValue(applying);
    api.readStoreTemplateInstalls.mockResolvedValue({
      installs: [{ ...reviewing, openUpdate: applying, lastUpdate: applying }],
    });
    const view = await mountI18n(frame());
    expect(currentStep()).toContain("Review");
    expect(allByRole("link", undefined, stepper())).toEqual([]);
    expect(byRole("heading", "Update App portfolio")).toBeTruthy();
    for (const radio of allByRole("radio", "Use the template’s version"))
      await click(radio);
    await click(byRole("radio", "Keep"));
    const apply = byRole("button", "Apply as drafts");
    expect(apply.getAttribute("aria-disabled")).toBeNull();
    // Clicked twice: applied once.
    await act(async () => {
      apply.click();
      apply.click();
    });
    await settle(30);
    expect(api.applyStoreTemplateUpdate).toHaveBeenCalledOnce();
    expect(window.location.search).not.toContain("step");
    // On to Publish: Review done, still no link.
    expect(currentStep()).toContain("Publish");
    expect(allByRole("link", undefined, stepper())).toEqual([]);
    expect(queryByRole("button", "Apply as drafts")).toBeNull();
    await view.unmount();
  });

  it("keeps every decision when applying fails", async () => {
    api.getStoreTemplatePlan.mockResolvedValue(plan);
    api.applyStoreTemplateUpdate.mockRejectedValue(
      new ApiError(500, "internal_error"),
    );
    const view = await mountI18n(frame());
    await click(allByRole("radio", "Keep mine")[0]!);
    const before = allByRole("radio").filter(
      (radio) => radio.getAttribute("aria-checked") === "true",
    );
    expect(before).toHaveLength(1);
    await click(allByRole("radio", "Use the template’s version")[1]!);
    await click(byRole("radio", "Keep"));
    await click(byRole("button", "Apply as drafts"));
    expect(byRole("alert")).toBeTruthy();
    expect(
      allByRole("radio").filter(
        (radio) => radio.getAttribute("aria-checked") === "true",
      ),
    ).toHaveLength(3);
    expect(currentStep()).toContain("Review");
    await view.unmount();
  });

  it("sends the changed decision when Apply is tried again after a failure", async () => {
    const applying = applied();
    api.getStoreTemplatePlan.mockResolvedValue(plan);
    api.applyStoreTemplateUpdate
      .mockReset()
      .mockRejectedValueOnce(new ApiError(500, "internal_error"))
      .mockResolvedValue(applying);
    api.readStoreTemplateInstalls.mockResolvedValue({
      installs: [{ ...reviewing, openUpdate: applying, lastUpdate: applying }],
    });
    const view = await mountI18n(frame());
    for (const radio of allByRole("radio", "Use the template’s version"))
      await click(radio);
    await click(byRole("radio", "Keep"));
    await click(byRole("button", "Apply as drafts"));
    expect(byRole("alert")).toBeTruthy();
    // Changed after the failure: the retry sends the new choice.
    await click(allByRole("radio", "Keep mine")[0]!);
    await click(byRole("button", "Apply as drafts"));
    expect(api.applyStoreTemplateUpdate).toHaveBeenCalledTimes(2);
    const sent = (call: number) =>
      (
        api.applyStoreTemplateUpdate.mock.calls[call]![2] as {
          decisions: { ref: string; choice: string }[];
        }
      ).decisions;
    expect(sent(0)).toContainEqual({ ref: ASKED[0], choice: "template" });
    expect(sent(1)).toEqual([
      { ref: ASKED[0], choice: "customer" },
      { ref: ASKED[1], choice: "template" },
      { ref: ASKED[2], choice: "keep" },
    ]);
    expect(currentStep()).toContain("Publish");
    await view.unmount();
  });

  it("offers Try again when the plan cannot be loaded, and shows the plan once it loads", async () => {
    api.getStoreTemplatePlan
      .mockReset()
      .mockRejectedValueOnce(new ApiError(500, "internal_error"))
      .mockResolvedValue(plan);
    const view = await mountI18n(frame());
    const alert = byRole("alert");
    expect(allByRole("radiogroup")).toEqual([]);
    // Apply says why it cannot be used.
    const apply = byRole("button", "Apply as drafts");
    expect(apply.getAttribute("aria-disabled")).toBe("true");
    expect(accessibleDescription(apply)).toBe(
      "The update couldn’t be loaded. Try again first.",
    );
    await click(byRole("button", "Try again", alert));
    expect(api.getStoreTemplatePlan).toHaveBeenCalledTimes(2);
    expect(queryByRole("alert")).toBeNull();
    expect(allByRole("radiogroup")).toHaveLength(3);
    expect(byRole("group", "Before you continue")).toBeTruthy();
    await view.unmount();
  });

  it("has no footer bar while an applied update's steps hold their own actions", async () => {
    const open = applied();
    const view = await mountI18n(
      <StoreUpdateReview
        workspaceId={W}
        install={{ ...reviewing, openUpdate: open, lastUpdate: open }}
        screens={null}
        dashboardNames={{}}
        canCopy
        canSwap
        changeAppsHref="/apps"
      />,
    );
    expect(currentStep()).toContain("Publish");
    expect(document.querySelector('[data-slot="wizard-footer"]')).toBeNull();
    // An update comes first: no "Change apps" while one is open.
    expect(queryByRole("link", "Change apps")).toBeNull();
    await view.unmount();
  });

  it("offers Change apps once the update is finished or up to date", async () => {
    const swapped = applied({
      drafts: [],
      dashboards: [
        entry({ copyId: COPY, swappedAt: "2026-11-14T11:00:00.000Z" }),
      ],
    });
    const finished = await mountI18n(
      <StoreUpdateReview
        workspaceId={W}
        install={{
          ...reviewing,
          updateAvailable: false,
          lastUpdate: swapped,
        }}
        screens={null}
        dashboardNames={{}}
        canCopy
        canSwap
        changeAppsHref="/apps"
      />,
    );
    expect(byRole("link", "Change apps").getAttribute("href")).toBe("/apps");
    await finished.unmount();
    const upToDate = await mountI18n(
      <StoreUpdateReview
        workspaceId={W}
        install={{ ...reviewing, updateAvailable: false }}
        screens={null}
        dashboardNames={{}}
        canCopy
        canSwap
        changeAppsHref="/apps"
      />,
    );
    expect(hasText("This dashboard is up to date with its template.")).toBe(
      true,
    );
    expect(byRole("link", "Change apps").getAttribute("href")).toBe("/apps");
    await upToDate.unmount();
  });
});
