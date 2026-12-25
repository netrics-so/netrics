// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { formulaDraftKey } from "@/lib/studio-document";

import { renderHook } from "../test-hook";
import type { UnfinishedText } from "./unfinished-texts";
import {
  unsavedWork,
  useUnsavedWorkFor,
  type UnsavedWorkInput,
} from "./use-unsaved-work";

// The Studio's unsaved work and its leave guard (web UI redesign, stage 5,
// Task 8; spec "Leave guard for every dirty state", call 23, #1035).

const guard = vi.hoisted(() => ({ calls: [] as unknown[][] }));
vi.mock("@/lib/leave-guard", () => ({
  useLeaveGuard: (...args: unknown[]) => {
    guard.calls.push(args);
    return null;
  },
}));

const clean: UnsavedWorkInput = {
  draftDirty: false,
  unfinished: [],
  pending: false,
  saving: false,
  online: true,
};
const text: UnfinishedText = {
  key: "field:w1:currency",
  widgetId: "w1",
  slideId: "s1",
  tab: "style",
  fieldId: "w1-currency",
  text: "EU",
  label: "Currency",
};
const formula: UnfinishedText = {
  ...text,
  key: formulaDraftKey({ id: "w1", type: "measure" }),
  tab: "data",
  fieldId: "",
};

let view: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await view?.unmount();
  view = null;
  guard.calls.length = 0;
});

describe("unsavedWork", () => {
  it("is clean and says Saved with nothing held", () => {
    expect(unsavedWork(clean)).toEqual({ reasons: [], chip: "saved" });
  });

  it("each reason alone makes it dirty", () => {
    const cases: Array<[Partial<UnsavedWorkInput>, string, string]> = [
      [{ draftDirty: true }, "draft", "unsaved"],
      [{ unfinished: [formula] }, "formula", "unsaved"],
      [{ unfinished: [text] }, "unfinished", "unsaved"],
      [{ pending: true }, "pending", "checking"],
      [{ saving: true }, "saving", "saving"],
    ];
    for (const [input, reason, chip] of cases)
      expect(unsavedWork({ ...clean, ...input })).toEqual({
        reasons: [reason],
        chip,
      });
  });

  it("says Checking only while nothing else is unsaved, and Offline without a network", () => {
    expect(
      unsavedWork({ ...clean, draftDirty: true, pending: true }).chip,
    ).toBe("unsaved");
    expect(
      unsavedWork({ ...clean, draftDirty: true, online: false }).chip,
    ).toBe("offline");
    expect(unsavedWork({ ...clean, saving: true, online: false }).chip).toBe(
      "saving",
    );
  });
});

describe("useUnsavedWorkFor", () => {
  const mount = async (input: UnsavedWorkInput) => {
    const hook = await renderHook(useUnsavedWorkFor, input);
    view = hook;
    return hook;
  };

  it("useLeaveGuard is registered with history", async () => {
    await mount({ ...clean, draftDirty: true });
    expect(guard.calls.at(-1)).toEqual([true, undefined, { history: true }]);
  });

  it("the message while saving says the save finishes on its own", async () => {
    await mount({ ...clean, draftDirty: true, saving: true });
    expect(guard.calls.at(-1)).toEqual([
      true,
      "Your changes are being saved. Leave anyway? The save finishes on its own.",
      { history: true },
    ]);
  });

  it("while a check runs on a clean draft it says the result is lost", async () => {
    const hook = await mount({ ...clean, pending: true });
    expect(guard.calls.at(-1)).toEqual([
      true,
      "A check is still running. If you leave now, its result is lost.",
      { history: true },
    ]);
    // With unsaved edits beside the check: the guard's own question.
    await hook.rerender({ ...clean, pending: true, draftDirty: true });
    expect(guard.calls.at(-1)).toEqual([true, undefined, { history: true }]);
  });

  it("does not guard a clean Studio", async () => {
    const hook = await mount(clean);
    expect(hook.current().dirty).toBe(false);
    expect(guard.calls.at(-1)?.[0]).toBe(false);
  });
});
