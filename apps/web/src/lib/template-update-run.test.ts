import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import type {
  StoreTemplatePlan,
  StoreTemplateUpdate,
} from "@netrics/contracts";

import { ApiError } from "./api";
import {
  finishTemplateUpdate,
  prepareTemplateUpdate,
  productSlideKey,
  slideRemovals,
  type UpdateRun,
  type UpdateRunApi,
} from "./template-update-run";

const UPDATE = "00000000-0000-4000-8000-000000000001";
const RECORD = "00000000-0000-4000-8000-000000000002";
const ORIGINAL = "00000000-0000-4000-8000-000000000003";
const COPY = "00000000-0000-4000-8000-000000000004";

function plan(outcome: "template" | "choose" = "template"): StoreTemplatePlan {
  return {
    requestId: "00000000-0000-4000-8000-000000000005",
    fromVersion: 2,
    toVersion: 2,
    basis: "a".repeat(64),
    summary: { added: 1, changed: 0, removed: 0, conflicts: 0 },
    records: [
      {
        key: "dashboard:portfolio",
        kind: "dashboard",
        recordId: ORIGINAL,
        name: "Developer Portfolio",
        hasUnpublishedDraft: false,
        items: [
          {
            ref: "dashboard:portfolio#slide:focus",
            change: "added",
            outcome,
            original: null,
            current: null,
            next: {},
          },
        ],
      },
    ],
  } as unknown as StoreTemplatePlan;
}

function update(
  drafts: { published: boolean; overDraft?: boolean }[],
  copyId: string | null = null,
): StoreTemplateUpdate {
  return {
    id: UPDATE,
    drafts: drafts.map((draft) => ({
      key: "preparation:ops:state:x",
      kind: "preparation",
      recordId: RECORD,
      name: "State",
      version: 2,
      stale: false,
      published: draft.published,
      overDraft: draft.overDraft ?? false,
    })),
    dashboards: [
      {
        key: "dashboard:portfolio",
        originalId: ORIGINAL,
        copyId,
        swappedAt: null,
        swappedBackAt: null,
        ready: drafts.every((draft) => draft.published),
      },
    ],
  } as unknown as StoreTemplateUpdate;
}

function api(overrides: Partial<UpdateRunApi> = {}): UpdateRunApi {
  return {
    plan: vi.fn(async () => plan()),
    apply: vi.fn(async () => update([{ published: false }])),
    impact: vi.fn(async () => ({
      impact: LIVE,
      versions: [{ recordId: RECORD, version: 2 }],
    })) as unknown as UpdateRunApi["impact"],
    publish: vi.fn(async () => ({
      update: update([{ published: true }]),
      published: 1,
      failed: null,
    })),
    copy: vi.fn(async () => update([{ published: true }], COPY)),
    swap: vi.fn(async () => update([{ published: true }], COPY)),
    ...overrides,
  };
}

/** A live dashboard on a screen reads the drafted preparation. */
const LIVE = {
  dashboards: [{ id: ORIGINAL, name: "Developer Portfolio", widgets: [] }],
  screens: [{ id: COPY, name: "Office TV", dashboardId: ORIGINAL }],
};

const ready = (calls: UpdateRunApi) =>
  prepareTemplateUpdate(calls) as Promise<
    Extract<UpdateRun, { kind: "ready" }>
  >;

describe("preparing a template's update after a product change (#879)", () => {
  it("applies as drafts and reads their impact, publishing, copying and swapping nothing", async () => {
    const calls = api();
    const prepared = await ready(calls);
    expect(prepared).toMatchObject({
      kind: "ready",
      publish: {
        versions: [{ recordId: RECORD, version: 2 }],
        // What the owner confirms: the live dashboard and its screen.
        impact: LIVE,
      },
    });
    expect(calls.apply).toHaveBeenCalledWith({
      basis: "a".repeat(64),
      decisions: [],
    });
    expect(calls.publish).not.toHaveBeenCalled();
    expect(calls.copy).not.toHaveBeenCalled();
    expect(calls.swap).not.toHaveBeenCalled();
  });

  it("finishes only what was confirmed: those versions, then copy and swap", async () => {
    const calls = api();
    const prepared = await ready(calls);
    expect(
      await finishTemplateUpdate(calls, prepared, { canSwap: true }),
    ).toEqual({ kind: "done", swapped: true });
    expect(calls.publish).toHaveBeenCalledWith(UPDATE, [
      { recordId: RECORD, version: 2 },
    ]);
    expect(calls.copy).toHaveBeenCalledWith(UPDATE, "dashboard:portfolio");
    expect(calls.swap).toHaveBeenCalledWith(UPDATE, "dashboard:portfolio");
    // Without the right to swap: published and copied, not on the screens.
    const noSwap = api();
    expect(
      await finishTemplateUpdate(noSwap, await ready(noSwap), {
        canSwap: false,
      }),
    ).toEqual({ kind: "done", swapped: false });
    expect(noSwap.swap).not.toHaveBeenCalled();
  });

  it("has nothing to publish when the update made no data draft", async () => {
    const calls = api({ apply: vi.fn(async () => update([])) });
    const prepared = await ready(calls);
    expect(prepared.publish).toBeNull();
    expect(calls.impact).not.toHaveBeenCalled();
    await finishTemplateUpdate(calls, prepared, { canSwap: true });
    expect(calls.publish).not.toHaveBeenCalled();
    expect(calls.swap).toHaveBeenCalled();
  });

  it("leaves a customer's unpublished draft to the update page, applying nothing", async () => {
    const drafted = plan();
    (
      drafted.records[0] as { hasUnpublishedDraft: boolean }
    ).hasUnpublishedDraft = true;
    const calls = api({ plan: vi.fn(async () => drafted) });
    expect(await prepareTemplateUpdate(calls)).toEqual({
      kind: "review",
      reason: "drafts",
    });
    expect(calls.apply).not.toHaveBeenCalled();
  });

  it("stops at a record only redrafted for its inputs over a customer's draft", async () => {
    const calls = api({
      apply: vi.fn(async () => update([{ published: false, overDraft: true }])),
    });
    expect(await prepareTemplateUpdate(calls)).toEqual({
      kind: "review",
      reason: "drafts",
    });
    expect(calls.impact).not.toHaveBeenCalled();
    expect(calls.publish).not.toHaveBeenCalled();
  });

  it("stops when a draft changed between the apply and the impact", async () => {
    for (const versions of [
      [{ recordId: RECORD, version: 3 }],
      [
        { recordId: RECORD, version: 2 },
        { recordId: "00000000-0000-4000-8000-000000000009", version: 1 },
      ],
    ]) {
      const calls = api({
        impact: vi.fn(async () => ({
          impact: LIVE,
          versions,
        })) as unknown as UpdateRunApi["impact"],
      });
      expect(await prepareTemplateUpdate(calls)).toEqual({
        kind: "review",
        reason: "store_update_draft_changed",
      });
      expect(calls.publish).not.toHaveBeenCalled();
    }
  });

  it("stops before applying anything when the plan asks a decision", async () => {
    const calls = api({ plan: vi.fn(async () => plan("choose")) });
    expect(await prepareTemplateUpdate(calls)).toEqual({
      kind: "review",
      reason: "decisions",
    });
    expect(calls.apply).not.toHaveBeenCalled();
  });

  it("removes only the slides the change removed, with their widgets", async () => {
    const key = await productSlideKey("project-", "product:p1");
    // The server's key: the first 16 hex digits of the id's SHA-256.
    expect(key).toBe(
      "project-" +
        createHash("sha256").update("product:p1").digest("hex").slice(0, 16),
    );
    const removal = (ref: string) => ({
      ref: `dashboard:portfolio#${ref}`,
      change: "removed",
      outcome: "propose_removal",
    });
    const planOf = (items: ReturnType<typeof removal>[]) =>
      ({
        ...plan(),
        records: [{ ...plan().records[0]!, items }],
      }) as unknown as StoreTemplatePlan;
    const removing = planOf([
      removal(`slide:${key}`),
      removal(`widget:${key}:state`),
      removal("widget:project-other:state"),
    ]);
    expect(slideRemovals(removing, new Set([key]))).toEqual({
      [`dashboard:portfolio#slide:${key}`]: "remove",
      [`dashboard:portfolio#widget:${key}:state`]: "remove",
    });
    expect(
      await prepareTemplateUpdate(api({ plan: vi.fn(async () => removing) }), {
        removeSlides: new Set([key]),
      }),
    ).toEqual({ kind: "review", reason: "decisions" });
    // A widget the template removes from a slide that stays is not this
    // change's: the owner decides it.
    const surviving = planOf([removal(`widget:${key}:state`)]);
    expect(slideRemovals(surviving, new Set([key]))).toEqual({});
    const only = planOf([
      removal(`slide:${key}`),
      removal(`widget:${key}:state`),
    ]);
    const applied = api({ plan: vi.fn(async () => only) });
    expect(
      (await prepareTemplateUpdate(applied, { removeSlides: new Set([key]) }))
        .kind,
    ).toBe("ready");
    expect(applied.apply).toHaveBeenCalledWith({
      basis: "a".repeat(64),
      decisions: [
        { ref: `dashboard:portfolio#slide:${key}`, choice: "remove" },
        { ref: `dashboard:portfolio#widget:${key}:state`, choice: "remove" },
      ],
    });
  });

  it("answers up to date, and stops at a refused step or a failed publish", async () => {
    expect(
      await prepareTemplateUpdate(
        api({
          plan: vi.fn(async () => {
            throw new ApiError(409, "store_template_up_to_date");
          }),
        }),
      ),
    ).toEqual({ kind: "upToDate" });
    expect(
      await prepareTemplateUpdate(
        api({
          apply: vi.fn(async () => {
            throw new ApiError(409, "store_update_open");
          }),
        }),
      ),
    ).toEqual({ kind: "review", reason: "store_update_open" });
    const calls = api({
      publish: vi.fn(async () => ({
        update: update([{ published: false }]),
        published: 0,
        failed: {
          key: "preparation:ops:state:x",
          kind: "preparation" as const,
          recordId: RECORD,
          name: "State",
          error: "store_update_draft_changed",
        },
      })),
    });
    expect(
      await finishTemplateUpdate(calls, await ready(calls), { canSwap: true }),
    ).toEqual({ kind: "review", reason: "store_update_draft_changed" });
    expect(calls.copy).not.toHaveBeenCalled();
  });
});
