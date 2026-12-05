import { describe, expect, it } from "vitest";

import { pendingEdits } from "./studio-pending";

// The Studio's pending edits (#1022): a save waits until every check whose
// answer changes the draft has settled, answered or failed.

describe("pending edits", () => {
  it("counts work until it settles, answered or failed", async () => {
    const pending = pendingEdits();
    let answer!: (value: string) => void;
    let fail!: (cause: Error) => void;
    const answered = pending.track(
      new Promise<string>((resolve) => (answer = resolve)),
    );
    const failed = pending.track(
      new Promise<string>((_, reject) => (fail = reject)),
    );
    expect(pending.count).toBe(2);
    answer("columns");
    expect(await answered).toBe("columns");
    expect(pending.count).toBe(1);
    fail(new Error("offline"));
    await expect(failed).rejects.toThrow("offline");
    expect(pending.count).toBe(0);
  });

  it("stops counting work made moot, though its request is still out", async () => {
    const pending = pendingEdits();
    let current = true;
    let answer!: () => void;
    const work = pending.track(
      new Promise<void>((resolve) => (answer = resolve)),
      () => current,
    );
    let told = 0;
    pending.subscribe(() => (told += 1));
    expect(pending.count).toBe(1);
    // Another slide shown: the check no longer holds a save up.
    current = false;
    expect(pending.count).toBe(0);
    answer();
    await work;
    expect(told).toBe(1);
  });

  it("is settled before the caller's next step runs", async () => {
    const pending = pendingEdits();
    const seen: number[] = [];
    await pending.track(Promise.resolve()).then(() => seen.push(pending.count));
    expect(seen).toEqual([0]);
  });
});
