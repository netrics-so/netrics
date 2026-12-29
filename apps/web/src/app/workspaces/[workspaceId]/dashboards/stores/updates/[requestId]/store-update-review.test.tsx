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

import { StoreUpdateReview } from "./store-update-review";
import { confirmSwap, swapConfirmation } from "./update/dashboard-steps";
import { withChoice } from "./update/decisions";
import { ProgressView } from "./update/progress-view";
import { ReviewView } from "./update/review-view";

// A case that fails before its unmount leaves nothing for the next one.
afterEach(() => {
  document.body.innerHTML = "";
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
}));

// Successes are notices (the shell reads them out).
const notify = vi.hoisted(() => vi.fn());
vi.mock("@/lib/notify/notify-provider", async (original) => ({
  ...(await original<typeof import("@/lib/notify/notify-provider")>()),
  useNotify: () => notify,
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
  publishStoreTemplateDrafts: vi.fn(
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
const SECOND = "00000000-0000-4000-8000-000000000012";
const REVENUE = "00000000-0000-4000-8000-0000000000c3";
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
/** Static markup put in the document, to be read by role and name. */
const shown = (html: string) => {
  document.body.innerHTML = html;
  return document.body;
};
const disabledWith = (control: HTMLElement, reason: string) => {
  expect(control.getAttribute("aria-disabled")).toBe("true");
  expect(accessibleDescription(control)).toBe(reason);
};
/** Text a sighted person reads (not a hidden description). */
const visible = (text: string, within: ParentNode = document) =>
  [...within.querySelectorAll("p")].some(
    (line) => !line.closest("[hidden]") && line.textContent === text,
  );
const enabled = (control: HTMLElement) =>
  control.getAttribute("aria-disabled") !== "true" &&
  !(control as HTMLButtonElement).disabled;
/** A dashboard's Card (a section named by its heading). */
const cardOf = (name: string) =>
  byRole("heading", name).closest("section") as HTMLElement;

describe("publishing, copying and swapping an update (11E)", () => {
  it.each(["en", "de"] as const)(
    "keeps the copy step disabled until every draft is published (%s)",
    (locale) => {
      const t = webTranslator(locale, "storeUpdate");
      const create = t("progress.createCopy");
      shown(progress({}, locale));
      disabledWith(byRole("button", create), t("progress.copyWaiting"));
      // The reason is also said beside the button, where it is seen.
      expect(visible(t("progress.copyWaiting"))).toBe(true);
      // Each draft links to its editor in data settings.
      expect(byRole("link", "App downloads").getAttribute("href")).toBe(
        `/workspaces/${W}/data?model=${MODEL}`,
      );
      shown(
        progress(
          {
            update: applied({
              drafts: [{ ...applied().drafts[0]!, published: true }],
              dashboards: [entry({ ready: true })],
            }),
          },
          locale,
        ),
      );
      expect(enabled(byRole("button", create))).toBe(true);
      expect(hasText(t("progress.published"))).toBe(true);
      // Without dashboards:create the button says who can.
      shown(
        progress(
          {
            canCopy: false,
            update: applied({ dashboards: [entry({ ready: true })] }),
          },
          locale,
        ),
      );
      disabledWith(byRole("button", create), t("progress.copyCannot"));
    },
  );

  it.each(["en", "de"] as const)(
    "lists the screens a swap would move and those it cannot (%s)",
    (locale) => {
      const t = webTranslator(locale, "storeUpdate");
      const copied = applied({
        drafts: [],
        dashboards: [entry({ copyId: COPY })],
      });
      shown(progress({ update: copied }, locale));
      expect(
        hasText(
          locale === "en"
            ? "Moves 2 screens: Lobby and Kitchen"
            : "Verschiebt 2 Bildschirme: Lobby und Kitchen",
        ),
      ).toBe(true);
      expect(hasText("Old hall")).toBe(false);
      expect(byRole("link", t("progress.openCopy")).getAttribute("href")).toBe(
        `/workspaces/${W}/dashboards/${COPY}/studio`,
      );
      shown(
        progress(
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
        ),
      );
      expect(
        hasText(
          locale === "en"
            ? "No screen moved: Lobby has a fixed scope the updated dashboard can’t show."
            : "Kein Bildschirm wurde verschoben: Lobby hat einen festen Bereich, den das aktualisierte Dashboard nicht zeigen kann.",
          byRole("alert"),
        ),
      ).toBe(true);
      // Moving screens needs devices:manage.
      shown(progress({ update: copied, canSwap: false }, locale));
      disabledWith(
        byRole(
          "button",
          locale === "en" ? "Switch 2 screens" : "2 Bildschirme wechseln",
        ),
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
      shown(progress({ update: swapped, closable: false }, locale));
      expect(
        enabled(
          byRole("button", locale === "en" ? "Switch back" : "Zurückwechseln"),
        ),
      ).toBe(true);
      expect(
        byRole(
          "heading",
          locale === "en" ? "Update finished" : "Update abgeschlossen",
        ),
      ).toBeTruthy();
      shown(
        progress(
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
        ),
      );
      expect(
        byRole(
          "button",
          locale === "en"
            ? "Use the updated dashboard again"
            : "Aktualisiertes Dashboard wieder nutzen",
        ),
      ).toBeTruthy();
    },
  );

  it.each(["en", "de"] as const)(
    "asks to publish again a draft published before its inputs, with its link (%s)",
    (locale) => {
      shown(
        progress(
          {
            update: applied({
              drafts: [
                { ...applied().drafts[0]!, published: false, stale: true },
              ],
              dashboards: [entry({ ready: false })],
            }),
          },
          locale,
        ),
      );
      expect(
        hasText(
          locale === "en" ? "Needs publishing again" : "Erneut veröffentlichen",
        ),
      ).toBe(true);
      // Why, under its row: the draft's link is described by it.
      expect(accessibleDescription(byRole("link", "App downloads"))).toBe(
        webTranslator(locale, "storeUpdate")("progress.staleDetail"),
      );
      expect(byRole("link", "App downloads").getAttribute("href")).toBe(
        `/workspaces/${W}/data?model=${MODEL}`,
      );
      expect(
        byRole(
          "button",
          locale === "en"
            ? "Create the updated dashboard"
            : "Aktualisiertes Dashboard erstellen",
        ).getAttribute("aria-disabled"),
      ).toBe("true");
    },
  );
  it("offers to discard copy edits and to recreate a copy of a changed original", () => {
    const copied = applied({
      drafts: [],
      dashboards: [entry({ copyId: COPY })],
    });
    shown(
      progress({
        update: copied,
        problem: {
          key: "dashboard:portfolio",
          action: "copy",
          names: [],
          error: new ApiError(409, "store_update_copy_edited"),
        },
      }),
    );
    expect(
      byRole(
        "button",
        "Discard my edits to the copy and create it again",
        byRole("alert"),
      ),
    ).toBeTruthy();
    shown(
      progress({
        update: copied,
        problem: {
          key: "dashboard:portfolio",
          action: "swap",
          names: [],
          error: new ApiError(409, "store_update_original_changed"),
        },
      }),
    );
    expect(
      byRole("button", "Create the copy again", byRole("alert")),
    ).toBeTruthy();
    shown(
      progress({
        update: copied,
        problem: {
          key: "dashboard:portfolio",
          action: "copy",
          names: ["Ratings"],
          error: new ApiError(409, "store_update_unmergeable"),
        },
      }),
    );
    expect(
      hasText("can’t be made with these widgets: Ratings.", byRole("alert")),
    ).toBe(true);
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

  // Task 28: the steps on @netrics/ui.
  it("the drafts table lists them in publish order and marks the one publishing stopped at with its error as detail", () => {
    const drafts = [
      ["preparation:a", "preparation", PREP, "Downloads, all stores", true],
      ["model:downloads", "model", MODEL, "App downloads", false],
      ["model:revenue", "model", REVENUE, "Revenue", false],
    ] as const;
    shown(
      progress({
        canPublish: true,
        update: applied({
          drafts: drafts.map(([key, kind, recordId, name, published]) => ({
            key,
            kind,
            recordId,
            name,
            version: 2,
            published,
            stale: false,
          })),
        }),
        publishFailure: {
          key: "model:downloads",
          kind: "model",
          recordId: MODEL,
          name: "App downloads",
          error: "store_update_draft_changed",
        },
      }),
    );
    const table = byRole("table", "Drafts of this update, in publishing order");
    const rows = allByRole("row", undefined, table).slice(1);
    expect(
      rows.map((row) => allByRole("link", undefined, row)[0]!.textContent),
    ).toEqual(["Downloads, all stores", "App downloads", "Revenue"]);
    expect(rows.map((row) => hasText("Not published yet", row))).toEqual([
      false,
      true,
      true,
    ]);
    expect(hasText("Published", rows[0]!)).toBe(true);
    // The draft it stopped at carries its error; the others nothing.
    const [, stopped, after] = rows.map(
      (row) => allByRole("link", undefined, row)[0]!,
    );
    expect(accessibleDescription(stopped!)).toContain(
      "It was edited after you confirmed publishing it",
    );
    expect(accessibleDescription(after!)).toBe("");
    // What was done, and the one next step the row's error names too:
    // edited since the question, so Publish all again (no data settings).
    const alert = byRole("alert");
    expect(hasText("Publishing stopped at App downloads", alert)).toBe(true);
    expect(
      hasText(
        "The draft above it is published. Publish all in order again to review what changed.",
        alert,
      ),
    ).toBe(true);
    expect(queryByRole("link", "Open in data settings", alert)).toBeNull();
  });

  /** Four drafts; publishing stopped at `at`; `published` by index. */
  const stoppedAt = (
    at: number,
    published: readonly boolean[],
    error = "data_source_not_found",
  ) => {
    const names = ["Stores", "App downloads", "Revenue", "Ratings"];
    const ids = [PREP, MODEL, REVENUE, SECOND];
    shown(
      progress({
        canPublish: true,
        update: applied({
          drafts: names.map((name, index) => ({
            key: `model:${index}`,
            kind: "model" as const,
            recordId: ids[index]!,
            name,
            version: 2,
            published: published[index]!,
            stale: false,
          })),
        }),
        publishFailure: {
          key: `model:${at}`,
          kind: "model",
          recordId: ids[at]!,
          name: names[at]!,
          error,
        },
      }),
    );
    return byRole("alert");
  };

  it("says how many drafts were published before the one it stopped at, in the middle and at the first", () => {
    // Stopped at the third; the fourth was published by hand before:
    // only the two above the stop count.
    const middle = stoppedAt(2, [true, true, false, true]);
    expect(hasText("Publishing stopped at Revenue", middle)).toBe(true);
    expect(
      hasText(
        "The 2 drafts above it are published. Fix it in data settings, then publish the rest.",
        middle,
      ),
    ).toBe(true);
    expect(
      byRole("link", "Open in data settings", middle).getAttribute("href"),
    ).toBe(`/workspaces/${W}/data?model=${REVENUE}`);
    // Stopped at the first, the fourth published by hand: none above it
    // is, which is all the line says.
    const first = stoppedAt(0, [false, false, false, true]);
    expect(
      hasText(
        "No draft above it is published. Fix it in data settings, then publish the rest.",
        first,
      ),
    ).toBe(true);
  });

  it("a failed copy shows the card's banner and keeps the other dashboards' actions", () => {
    shown(
      progress({
        update: applied({
          drafts: [],
          dashboards: [
            entry({ ready: true }),
            entry({ key: "dashboard:second", originalId: SECOND, ready: true }),
          ],
        }),
        dashboardNames: { [ORIGINAL]: "App portfolio", [SECOND]: "Games" },
        problem: {
          key: "dashboard:portfolio",
          action: "copy",
          names: [],
          error: new ApiError(409, "store_update_copy_edited"),
        },
      }),
    );
    const failed = cardOf("App portfolio"),
      other = cardOf("Games");
    expect(
      byRole(
        "button",
        "Discard my edits to the copy and create it again",
        byRole("alert", undefined, failed),
      ),
    ).toBeTruthy();
    expect(queryByRole("alert", undefined, other)).toBeNull();
    for (const card of [failed, other])
      expect(
        enabled(byRole("button", "Create the updated dashboard", card)),
      ).toBe(true);
  });

  it("shows Publish as done once every draft is published, with nothing left to do there", () => {
    shown(
      progress({
        canPublish: true,
        update: applied({
          drafts: [{ ...applied().drafts[0]!, published: true }],
          dashboards: [entry({ ready: true })],
        }),
      }),
    );
    const publish = byRole("heading", "Publish the data drafts").closest(
      "section",
    ) as HTMLElement;
    expect(
      visible(
        "Every draft is published, and your data reads them now. Nothing is left to do here.",
        publish,
      ),
    ).toBe(true);
    expect(hasText("Done", publish)).toBe(true);
    expect(hasText("Publish all drafts in the order listed", publish)).toBe(
      false,
    );
    expect(allByRole("button", undefined, publish)).toEqual([]);
  });

  it("names a switched dashboard's card by the copy in use, not the archived original", () => {
    shown(
      progress({
        update: applied({
          drafts: [],
          dashboards: [
            entry({ copyId: COPY, swappedAt: "2026-11-14T11:00:00.000Z" }),
          ],
        }),
        dashboardNames: {
          [ORIGINAL]: "App portfolio (archived 2026-11-14)",
          [COPY]: "App portfolio",
        },
        closable: false,
      }),
    );
    expect(cardOf("App portfolio")).toBeTruthy();
    expect(
      queryByRole("heading", "App portfolio (archived 2026-11-14)"),
    ).toBeNull();
  });

  it("Switch 2 screens names both screens in the question", async () => {
    const ask = vi.fn(async () => false);
    const view = await mountI18n(
      <ProgressView
        workspaceId={W}
        update={applied({ drafts: [], dashboards: [entry({ copyId: COPY })] })}
        screens={screens}
        dashboardNames={{ [ORIGINAL]: "App portfolio" }}
        canCopy
        canSwap
        pending={null}
        problem={null}
        actions={{ ...noActions, ask }}
        closable
      />,
    );
    await click(byRole("button", "Switch 2 screens"));
    expect(ask).toHaveBeenCalledOnce();
    expect(ask).toHaveBeenCalledWith(
      expect.objectContaining({
        text: "Move 2 screens (Lobby and Kitchen) to the updated dashboard? The original is archived, and you can switch back.",
        // The confirm button repeats the button that asked.
        confirm: "Switch 2 screens",
      }),
    );
    await view.unmount();
  });

  it("sends a copy once when Create the updated dashboard is clicked twice", async () => {
    const copy = vi.fn();
    const view = await mountI18n(
      <ProgressView
        workspaceId={W}
        update={applied({ drafts: [], dashboards: [entry({ ready: true })] })}
        screens={screens}
        dashboardNames={{ [ORIGINAL]: "App portfolio" }}
        canCopy
        canSwap
        pending={null}
        problem={null}
        actions={{ ...noActions, copy }}
        closable
      />,
    );
    const create = byRole("button", "Create the updated dashboard");
    await act(async () => {
      create.click();
      create.click();
    });
    expect(copy).toHaveBeenCalledOnce();
    expect(copy).toHaveBeenCalledWith("dashboard:portfolio");
    await view.unmount();
  });

  it.each([
    [
      "Publish all in order",
      "publishAll",
      applied({ dashboards: [entry({ ready: false })] }),
    ],
    [
      "Check again",
      "refresh",
      applied({ dashboards: [entry({ ready: false })] }),
    ],
    [
      "Switch 2 screens",
      "ask",
      applied({ drafts: [], dashboards: [entry({ copyId: COPY })] }),
    ],
    [
      "Switch back",
      "ask",
      applied({
        drafts: [],
        dashboards: [
          entry({ copyId: COPY, swappedAt: "2026-11-14T11:00:00.000Z" }),
        ],
      }),
    ],
  ] as const)(
    "sends once when %s is clicked twice",
    async (label, action, value) => {
      const spy = vi.fn(async () => false);
      const view = await mountI18n(
        <ProgressView
          workspaceId={W}
          update={value}
          screens={screens}
          dashboardNames={{ [ORIGINAL]: "App portfolio" }}
          canCopy
          canSwap
          canPublish
          pending={null}
          problem={null}
          actions={{ ...noActions, [action]: spy }}
          closable
        />,
      );
      const button = byRole("button", label);
      // The second press comes while the first is on its way.
      await act(async () => {
        button.click();
        button.click();
      });
      expect(spy).toHaveBeenCalledOnce();
      await view.unmount();
    },
  );

  it("a finished update offers Switch back and Close update", async () => {
    const view = await mountI18n(
      <StoreUpdateReview
        workspaceId={W}
        install={{
          requestId: REQUEST,
          name: "App portfolio",
          templateVersion: 2,
          latestVersion: 2,
          newerVersion: false,
          updateAvailable: false,
          summary: null,
          error: null,
          dashboardIds: [COPY],
          modelIds: [],
          preparationIds: [],
          openUpdate: null,
          lastUpdate: applied({
            drafts: [{ ...applied().drafts[0]!, published: true }],
            dashboards: [
              entry({ copyId: COPY, swappedAt: "2026-11-14T11:00:00.000Z" }),
            ],
          }),
        }}
        screens={screens}
        dashboardNames={{ [ORIGINAL]: "App portfolio" }}
        canCopy
        canSwap
      />,
    );
    const done = byRole("heading", "Update finished").closest(
      "section",
    ) as HTMLElement;
    expect(
      hasText("Every step is done. Switch back below at any time", done),
    ).toBe(true);
    expect(byRole("link", "Close update", done).getAttribute("href")).toBe(
      `/workspaces/${W}/dashboards`,
    );
    expect(enabled(byRole("button", "Switch back"))).toBe(true);
    // Nothing is left to stop or publish.
    expect(queryByRole("button", "Stop this update")).toBeNull();
    expect(queryByRole("button", "Publish all in order")).toBeNull();
    await view.unmount();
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
    "announces what succeeded once, as a notice (%s, %s)",
    async (locale, done, text) => {
      notify.mockReset();
      const view = await mountI18n(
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
          announcement={done}
        />,
        locale,
      );
      expect(notify).toHaveBeenCalledOnce();
      expect(notify).toHaveBeenCalledWith({ kind: "success", title: text });
      // The progress can take focus for the announcement.
      expect(
        byRole(
          "region",
          locale === "en" ? "Progress" : "Fortschritt",
        ).getAttribute("tabindex"),
      ).toBe("-1");
      await view.unmount();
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
    shown(
      renderI18n(
        <StoreUpdateReview
          workspaceId={W}
          install={install}
          screens={null}
          dashboardNames={{}}
          canCopy
          canSwap
        />,
      ),
    );
    expect(byRole("button", "Switch back")).toBeTruthy();
    expect(hasText("Loading the update…")).toBe(true);
  });

  it("offers to stop the update when the copy cannot be made", () => {
    shown(
      progress({
        update: applied({ drafts: [], dashboards: [entry({ ready: true })] }),
        problem: {
          key: "dashboard:portfolio",
          action: "copy",
          names: ["Ratings"],
          error: new ApiError(409, "store_update_unmergeable"),
        },
      }),
    );
    const alert = byRole("alert");
    expect(hasText("can’t be made with these widgets", alert)).toBe(true);
    expect(byRole("button", "Stop this update", alert)).toBeTruthy();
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
      // The words of the button that asked (Task 28 fix round 1).
      confirm: "Switch 2 screens",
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

  it("announces nothing before anything succeeded", async () => {
    notify.mockReset();
    const view = await mountI18n(
      <ProgressView
        workspaceId={W}
        update={applied()}
        screens={screens}
        dashboardNames={{}}
        canCopy
        canSwap
        pending={null}
        problem={null}
        actions={noActions}
        closable
      />,
    );
    expect(notify).not.toHaveBeenCalled();
    await view.unmount();
  });

  it("links an archived copy read-only after switching back", () => {
    shown(
      progress({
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
      }),
    );
    expect(
      allByRole("link").some((link) =>
        link.getAttribute("href")?.includes(`/dashboards/${COPY}/studio`),
      ),
    ).toBe(false);
    expect(
      byRole("link", "View the archived updated copy").getAttribute("href"),
    ).toBe(`/workspaces/${W}/dashboards/${COPY}`);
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
    const button = "Publish all in order";
    shown(progress({ canPublish: true }));
    expect(byRole("button", button).dataset.variant).toBe("primary");
    shown(progress({ canPublish: false }));
    expect(queryByRole("button", button)).toBeNull();
    // A finished or stopped update publishes nothing from here.
    shown(progress({ canPublish: true, closable: false }));
    expect(queryByRole("button", button)).toBeNull();
    shown(progress({ canPublish: true }, "de"));
    expect(
      byRole("button", "Alle der Reihe nach veröffentlichen"),
    ).toBeTruthy();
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
    shown(
      progress({
        canPublish: true,
        publishFailure: {
          key: "model:downloads",
          kind: "model",
          recordId: MODEL,
          name: "App downloads",
          error: "data_source_not_found",
        },
      }),
    );
    const alert = byRole("alert");
    expect(hasText("Publishing stopped at App downloads", alert)).toBe(true);
    expect(hasText("No draft above it is published.", alert)).toBe(true);
    expect(
      byRole("link", "Open in data settings", alert).getAttribute("href"),
    ).toBe(`/workspaces/${W}/data?model=${MODEL}`);
  });

  it("Publish all asks through the impact dialog and does not publish when the impact cannot be loaded", async () => {
    readImpact.mockClear();
    readImpact.mockImplementationOnce(() =>
      Promise.reject(new ApiError(500, "internal_error")),
    );
    api.publishStoreTemplateDrafts.mockClear();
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
    // Never published without the impact: Publish says why, Try again reads it.
    const publish = byRole("button", "Publish", dialog);
    expect(publish.getAttribute("aria-disabled")).toBe("true");
    expect(accessibleDescription(publish)).not.toBe("");
    expect(byRole("button", "Try again", dialog)).toBeTruthy();
    await click(publish);
    expect(api.publishStoreTemplateDrafts).not.toHaveBeenCalled();
    await click(byRole("button", "Cancel", dialog));
    expect(api.publishStoreTemplateDrafts).not.toHaveBeenCalled();
    await view.unmount();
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

  it("holds only Stop this update in the footer while an update is open, and asks before stopping", async () => {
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
    // The footer's start holds the way to stop the update (Task 28 fix
    // round 1), and nothing else: the steps hold their own actions.
    const footer = document.querySelector<HTMLElement>(
      '[data-slot="wizard-footer"]',
    )!;
    expect(allByRole("button", undefined, footer).map(accessibleName)).toEqual([
      "Stop this update",
    ]);
    expect(allByRole("button", "Stop this update")).toHaveLength(1);
    // An update comes first: no "Change apps" while one is open.
    expect(queryByRole("link", "Change apps")).toBeNull();
    // Its question is unchanged; Cancel stops nothing.
    await click(byRole("button", "Stop this update", footer));
    const question = byRole("dialog", "Stop this update?");
    await click(byRole("button", "Cancel", question));
    expect(queryByRole("dialog")).toBeNull();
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
