import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import type {
  StoreTemplatePlan,
  StoreTemplateUpdate,
} from "@netrics/contracts";

import { ApiError } from "./api";
import {
  productSlideKey,
  runTemplateUpdate,
  slideRemovals,
  swapCopies,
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
  drafts: { published: boolean }[],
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
      impact: { dependents: [] },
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

const DONE = {
  kind: "done",
  copies: [{ updateId: UPDATE, key: "dashboard:portfolio" }],
  complete: true,
};

describe("running a template's update in one go (#879)", () => {
  it("applies, publishes its own drafts at the read versions and copies, without swapping", async () => {
    const calls = api();
    expect(await runTemplateUpdate(calls)).toEqual(DONE);
    expect(calls.apply).toHaveBeenCalledWith({
      basis: "a".repeat(64),
      decisions: [],
    });
    expect(calls.publish).toHaveBeenCalledWith(UPDATE, [
      { recordId: RECORD, version: 2 },
    ]);
    expect(calls.copy).toHaveBeenCalledWith(UPDATE, "dashboard:portfolio");
    // Only after the owner confirms: swapCopies.
    expect(calls.swap).not.toHaveBeenCalled();
    expect(await swapCopies(calls.swap, DONE.copies)).toEqual({
      swapped: 1,
      error: null,
    });
    expect(calls.swap).toHaveBeenCalledWith(UPDATE, "dashboard:portfolio");
  });

  it("copies without publishing when the update made no draft", async () => {
    const calls = api({ apply: vi.fn(async () => update([])) });
    expect(await runTemplateUpdate(calls)).toEqual(DONE);
    expect(calls.publish).not.toHaveBeenCalled();
  });

  it("leaves a customer's unpublished draft to the update page, applying nothing", async () => {
    const drafted = plan();
    (
      drafted.records[0] as { hasUnpublishedDraft: boolean }
    ).hasUnpublishedDraft = true;
    const calls = api({ plan: vi.fn(async () => drafted) });
    expect(await runTemplateUpdate(calls)).toEqual({
      kind: "review",
      reason: "drafts",
    });
    expect(calls.apply).not.toHaveBeenCalled();
    expect(calls.publish).not.toHaveBeenCalled();
  });

  it("publishes nothing when a draft changed between the apply and the impact", async () => {
    for (const versions of [
      // Edited since the apply.
      [{ recordId: RECORD, version: 3 }],
      // Another draft than the update's.
      [
        { recordId: RECORD, version: 2 },
        { recordId: "00000000-0000-4000-8000-000000000009", version: 1 },
      ],
    ]) {
      const calls = api({
        impact: vi.fn(async () => ({
          impact: { dependents: [] },
          versions,
        })) as unknown as UpdateRunApi["impact"],
      });
      expect(await runTemplateUpdate(calls)).toEqual({
        kind: "review",
        reason: "store_update_draft_changed",
      });
      expect(calls.publish).not.toHaveBeenCalled();
      expect(calls.copy).not.toHaveBeenCalled();
    }
  });

  it("stops before applying anything when the plan asks a decision", async () => {
    const calls = api({ plan: vi.fn(async () => plan("choose")) });
    expect(await runTemplateUpdate(calls)).toEqual({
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
    // Another slide's removal is still the owner's to decide.
    const calls = api({ plan: vi.fn(async () => removing) });
    expect(
      await runTemplateUpdate(calls, { removeSlides: new Set([key]) }),
    ).toEqual({ kind: "review", reason: "decisions" });
    // A widget the template removes from the product's slide while the
    // slide stays is not this change's: the owner decides it.
    const surviving = planOf([removal(`widget:${key}:state`)]);
    expect(slideRemovals(surviving, new Set([key]))).toEqual({});
    expect(
      await runTemplateUpdate(api({ plan: vi.fn(async () => surviving) }), {
        removeSlides: new Set([key]),
      }),
    ).toEqual({ kind: "review", reason: "decisions" });
    const only = planOf([
      removal(`slide:${key}`),
      removal(`widget:${key}:state`),
    ]);
    const applied = api({ plan: vi.fn(async () => only) });
    expect(
      await runTemplateUpdate(applied, { removeSlides: new Set([key]) }),
    ).toEqual(DONE);
    expect(applied.apply).toHaveBeenCalledWith({
      basis: "a".repeat(64),
      decisions: [
        { ref: `dashboard:portfolio#slide:${key}`, choice: "remove" },
        { ref: `dashboard:portfolio#widget:${key}:state`, choice: "remove" },
      ],
    });
  });

  it("answers up to date, and stops at a refused step, a failed publish or a refused swap", async () => {
    expect(
      await runTemplateUpdate(
        api({
          plan: vi.fn(async () => {
            throw new ApiError(409, "store_template_up_to_date");
          }),
        }),
      ),
    ).toEqual({ kind: "upToDate" });
    expect(
      await runTemplateUpdate(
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
    expect(await runTemplateUpdate(calls)).toEqual({
      kind: "review",
      reason: "store_update_draft_changed",
    });
    expect(calls.copy).not.toHaveBeenCalled();
    expect(
      await swapCopies(
        vi.fn(async () => {
          throw new ApiError(409, "store_update_original_changed");
        }),
        DONE.copies,
      ),
    ).toEqual({ swapped: 0, error: "store_update_original_changed" });
  });
});
