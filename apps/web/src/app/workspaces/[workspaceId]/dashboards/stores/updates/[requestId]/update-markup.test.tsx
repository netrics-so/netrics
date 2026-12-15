import { describe, expect, it, vi } from "vitest";
import type {
  StoreTemplatePlan,
  StoreTemplateUpdate,
} from "@netrics/contracts";

import { ApiError } from "@/lib/api";
import { renderI18n } from "@/lib/i18n/test-render";
import type { StoreInstall } from "@/lib/store-updates";

import {
  ProgressView,
  ReviewView,
  StoreUpdateReview,
} from "./store-update-review";

/**
 * Characterisation of the update review's markup (Task 26): the split of
 * store-update-review.tsx into update/ must not change a byte of what it
 * renders. The stored strings were taken from the unsplit file. Deleted
 * when the review is rebuilt (Task 27).
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
}));

const W = "00000000-0000-4000-8000-000000000001";
const REQUEST = "00000000-0000-4000-8000-0000000000f1";
const MODEL = "00000000-0000-4000-8000-0000000000c1";
const PREP = "00000000-0000-4000-8000-0000000000c2";
const ORIGINAL = "00000000-0000-4000-8000-000000000010";
const COPY = "00000000-0000-4000-8000-000000000011";
const LOBBY = "00000000-0000-4000-8000-000000000041";
const KITCHEN = "00000000-0000-4000-8000-000000000042";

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
  basis: "a".repeat(64),
  summary: {
    measures: { added: 1, changed: 1, removed: 0 },
    steps: { added: 0, changed: 1, removed: 0 },
    widgets: { added: 1, changed: 0, removed: 2 },
    conflicts: 2,
    removals: 2,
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
      key: "preparation:source:x:downloads",
      kind: "preparation",
      recordId: null,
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
      recordId: ORIGINAL,
      name: "App portfolio",
      hasUnpublishedDraft: false,
      items: [
        {
          ref: "dashboard:portfolio#slide:1",
          change: "removed",
          outcome: "propose_removal",
          original: { name: "Reviews" },
          current: { name: "Reviews" },
        },
        {
          ref: "dashboard:portfolio#widget:reviews",
          change: "removed",
          outcome: "propose_removal",
          original: {
            type: "review",
            title: "Latest reviews",
            slide: "slide:1",
          },
          current: {
            type: "review",
            title: "Latest reviews",
            slide: "slide:1",
          },
        },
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
          ref: "dashboard:portfolio#widget:clock",
          change: "added",
          outcome: "template",
          next: { type: "clock", title: "", slide: "slide:0" },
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

const update: StoreTemplateUpdate = {
  id: "00000000-0000-4000-8000-0000000000e1",
  requestId: REQUEST,
  fromVersion: 1,
  toVersion: 2,
  createdAt: "2026-11-14T10:00:00.000Z",
  drafts: [],
  dashboards: [],
};
const draft = (
  values: Partial<StoreTemplateUpdate["drafts"][number]>,
): StoreTemplateUpdate["drafts"][number] => ({
  key: "model:downloads",
  kind: "model",
  recordId: MODEL,
  name: "App downloads",
  version: 2,
  published: false,
  stale: false,
  ...values,
});
const entry = (
  values: Partial<StoreTemplateUpdate["dashboards"][number]> = {},
): StoreTemplateUpdate["dashboards"][number] => ({
  key: "dashboard:portfolio",
  originalId: ORIGINAL,
  copyId: null,
  swappedAt: null,
  swappedBackAt: null,
  ready: false,
  ...values,
});
const install = (values: Partial<StoreInstall>): StoreInstall => ({
  requestId: REQUEST,
  name: "App portfolio",
  templateVersion: 2,
  latestVersion: 2,
  newerVersion: false,
  updateAvailable: false,
  summary: null,
  error: null,
  dashboardIds: [ORIGINAL],
  modelIds: [MODEL],
  preparationIds: [PREP],
  openUpdate: null,
  lastUpdate: null,
  ...values,
});
const screens = [
  { id: LOBBY, name: "Lobby", dashboardId: ORIGINAL, revokedAt: null },
  { id: KITCHEN, name: "Kitchen", dashboardId: COPY, revokedAt: null },
];
const actions = {
  publishAll: () => {},
  copy: () => {},
  swap: () => {},
  swapBack: () => {},
  close: () => {},
  refresh: () => {},
  ask: () => Promise.resolve(false),
};
const page = (value: StoreInstall, locale: "en" | "de" = "en") =>
  renderI18n(
    <StoreUpdateReview
      workspaceId={W}
      install={value}
      screens={screens}
      dashboardNames={{ [ORIGINAL]: "App portfolio", [COPY]: "Copy" }}
      canCopy
      canSwap
      canPublish
    />,
    locale,
  );

describe("the update review's markup (characterisation, Task 26)", () => {
  it.each(["en", "de"] as const)("a review with decisions (%s)", (locale) => {
    const html = renderI18n(
      <ReviewView
        plan={plan}
        decisions={{
          "model:downloads#measure:downloads_avg": "customer",
          "dashboard:portfolio#slide:1": "remove",
          "dashboard:portfolio#widget:reviews": "remove",
        }}
        onDecide={() => {}}
        onApply={() => {}}
        pending={false}
        notice="reloaded"
        error="Something went wrong."
      />,
      locale,
    );
    expect(html).toMatchSnapshot();
  });

  it("a change of apps: a removed connection's preparation as a whole", () => {
    const html = renderI18n(
      <ReviewView
        plan={{
          ...plan,
          records: [
            {
              key: "preparation:source:y:downloads",
              kind: "preparation",
              recordId: PREP,
              name: "Google downloads",
              hasUnpublishedDraft: false,
              items: [
                {
                  ref: "preparation:source:y:downloads#step:source",
                  change: "removed",
                  outcome: "propose_removal",
                  original: { type: "source", name: "" },
                  current: { type: "source", name: "" },
                },
              ],
            },
          ],
        }}
        decisions={{}}
        onDecide={() => {}}
        onApply={() => {}}
        pending
        notice={null}
        error={null}
        scopeChange
      />,
    );
    expect(html).toMatchSnapshot();
  });

  it.each(["en", "de"] as const)(
    "drafts stopped at an error (%s)",
    (locale) => {
      const html = renderI18n(
        <ProgressView
          workspaceId={W}
          update={{
            ...update,
            drafts: [
              draft({ published: true }),
              draft({
                key: "preparation:source:x:downloads",
                kind: "preparation",
                recordId: PREP,
                name: "Apple downloads",
                stale: true,
              }),
            ],
            dashboards: [entry()],
          }}
          screens={screens}
          dashboardNames={{ [ORIGINAL]: "App portfolio" }}
          canCopy
          canSwap
          canPublish
          pending={null}
          problem={null}
          publishFailure={{
            key: "preparation:source:x:downloads",
            kind: "preparation",
            recordId: PREP,
            name: "Apple downloads",
            error: "preparation_invalid",
          }}
          actions={actions}
          closable
          announcement="published"
        />,
        locale,
      );
      expect(html).toMatchSnapshot();
    },
  );

  it("a failed copy and a failed close, worded with what to do next", () => {
    const html = renderI18n(
      <ProgressView
        workspaceId={W}
        update={{
          ...update,
          drafts: [draft({ published: true })],
          dashboards: [entry({ ready: true })],
        }}
        screens={null}
        dashboardNames={{ [ORIGINAL]: "App portfolio" }}
        canCopy
        canSwap={false}
        pending="copy:dashboard:portfolio"
        problem={{
          key: "dashboard:portfolio",
          action: "copy",
          error: new ApiError(409, "store_update_copy_edited"),
          names: [],
        }}
        actions={actions}
        closable
      />,
    );
    expect(html).toMatchSnapshot();
  });

  it.each(["en", "de"] as const)("a copy ready to compare (%s)", (locale) => {
    const open = {
      ...update,
      drafts: [draft({ published: true })],
      dashboards: [entry({ copyId: COPY, ready: true })],
    };
    expect(
      page(install({ openUpdate: open, lastUpdate: open }), locale),
    ).toMatchSnapshot();
  });

  it.each(["en", "de"] as const)(
    "a finished update with Switch back (%s)",
    (locale) => {
      const done = {
        ...update,
        drafts: [draft({ published: true })],
        dashboards: [
          entry({
            copyId: COPY,
            ready: true,
            swappedAt: "2026-11-14T11:00:00.000Z",
          }),
          entry({
            key: "dashboard:reviews",
            originalId: COPY,
            copyId: ORIGINAL,
            ready: true,
            swappedAt: "2026-11-14T11:00:00.000Z",
            swappedBackAt: "2026-11-14T12:00:00.000Z",
          }),
        ],
      };
      expect(page(install({ lastUpdate: done }), locale)).toMatchSnapshot();
    },
  );

  it("a new review above the previous update's switch back", () => {
    const html = page(
      install({
        latestVersion: 3,
        newerVersion: true,
        updateAvailable: true,
        summary: plan.summary,
        lastUpdate: {
          ...update,
          dashboards: [
            entry({ copyId: COPY, swappedAt: "2026-11-14T11:00:00.000Z" }),
          ],
        },
      }),
    );
    expect(html).toMatchSnapshot();
  });

  it("an install updates are not available for, and one up to date", () => {
    expect(
      page(install({ error: "store_template_baseline_unavailable" })) +
        page(install({})),
    ).toMatchSnapshot();
  });
});
