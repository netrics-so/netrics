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

describe("running a template's update in one go (#879)", () => {
  it("applies, publishes at the read versions, copies and swaps", async () => {
    const calls = api();
    expect(await runTemplateUpdate(calls, { canSwap: true })).toEqual({
      kind: "done",
      swapped: true,
    });
    expect(calls.apply).toHaveBeenCalledWith({
      basis: "a".repeat(64),
      decisions: [],
    });
    expect(calls.publish).toHaveBeenCalledWith(UPDATE, [
      { recordId: RECORD, version: 2 },
    ]);
    expect(calls.copy).toHaveBeenCalledWith(UPDATE, "dashboard:portfolio");
    expect(calls.swap).toHaveBeenCalledWith(UPDATE, "dashboard:portfolio");
  });

  it("leaves the copy for the update page when the owner may not swap", async () => {
    const calls = api({ apply: vi.fn(async () => update([])) });
    expect(await runTemplateUpdate(calls, { canSwap: false })).toEqual({
      kind: "done",
      swapped: false,
    });
    expect(calls.publish).not.toHaveBeenCalled();
    expect(calls.swap).not.toHaveBeenCalled();
  });

  it("stops before applying anything when the plan asks a decision", async () => {
    const calls = api({ plan: vi.fn(async () => plan("choose")) });
    expect(await runTemplateUpdate(calls, { canSwap: true })).toEqual({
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
    const removing = {
      ...plan(),
      records: [
        {
          ...plan().records[0]!,
          items: [
            {
              ref: `dashboard:portfolio#slide:${key}`,
              change: "removed",
              outcome: "propose_removal",
            },
            {
              ref: `dashboard:portfolio#widget:${key}:state`,
              change: "removed",
              outcome: "propose_removal",
            },
            {
              ref: "dashboard:portfolio#widget:project-other:state",
              change: "removed",
              outcome: "propose_removal",
            },
          ],
        },
      ],
    } as unknown as StoreTemplatePlan;
    expect(slideRemovals(removing, new Set([key]))).toEqual({
      [`dashboard:portfolio#slide:${key}`]: "remove",
      [`dashboard:portfolio#widget:${key}:state`]: "remove",
    });
    // Another slide's removal is still the owner's to decide.
    const calls = api({ plan: vi.fn(async () => removing) });
    expect(
      await runTemplateUpdate(calls, {
        canSwap: true,
        removeSlides: new Set([key]),
      }),
    ).toEqual({ kind: "review", reason: "decisions" });
    const only = {
      ...removing,
      records: [
        {
          ...removing.records[0]!,
          items: removing.records[0]!.items.slice(0, 2),
        },
      ],
    } as StoreTemplatePlan;
    const applied = api({ plan: vi.fn(async () => only) });
    expect(
      await runTemplateUpdate(applied, {
        canSwap: true,
        removeSlides: new Set([key]),
      }),
    ).toEqual({ kind: "done", swapped: true });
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
      await runTemplateUpdate(
        api({
          plan: vi.fn(async () => {
            throw new ApiError(409, "store_template_up_to_date");
          }),
        }),
        { canSwap: true },
      ),
    ).toEqual({ kind: "upToDate" });
    expect(
      await runTemplateUpdate(
        api({
          apply: vi.fn(async () => {
            throw new ApiError(409, "store_update_open");
          }),
        }),
        { canSwap: true },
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
    expect(await runTemplateUpdate(calls, { canSwap: true })).toEqual({
      kind: "review",
      reason: "store_update_draft_changed",
    });
    expect(calls.copy).not.toHaveBeenCalled();
  });
});
