import { describe, expect, it } from "vitest";

import { applyWhileCurrent, liveTargets, pendingEdits } from "./studio-pending";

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

  it("a subscriber hears the start of tracked work", async () => {
    // The state chip says "Checking…" as soon as a check starts (#1035).
    const pending = pendingEdits();
    const heard: number[] = [];
    pending.subscribe(() => heard.push(pending.count));
    let answer!: () => void;
    const work = pending.track(
      new Promise<void>((resolve) => (answer = resolve)),
    );
    expect(heard).toEqual([1]);
    answer();
    await work;
    expect(heard).toEqual([1, 0]);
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

  it("drops an upload for a widget deleted meanwhile, and stops waiting for it", async () => {
    const pending = pendingEdits();
    const track = <V>(work: Promise<V>, isCurrent?: () => boolean) =>
      pending.track(work, isCurrent);
    const targets = liveTargets();
    targets.show("widget-1");
    const chosen: string[] = [];
    let uploaded!: (id: string) => void;
    const upload = applyWhileCurrent(
      track,
      new Promise<string>((resolve) => (uploaded = resolve)),
      targets.isCurrent("widget-1"),
      (id) => chosen.push(id),
    );
    expect(pending.count).toBe(1);
    // The widget deleted (its picker gone): a save no longer waits…
    targets.show(null);
    expect(pending.count).toBe(0);
    // …and the late image is not chosen.
    uploaded("image-1");
    await upload;
    expect(chosen).toEqual([]);
    // Another widget shown in the same picker: the same.
    targets.show("widget-2");
    await applyWhileCurrent(
      track,
      Promise.resolve("image-2"),
      targets.isCurrent("widget-1"),
      (id) => chosen.push(id),
    );
    expect(chosen).toEqual([]);
    // Still shown: chosen.
    await applyWhileCurrent(
      track,
      Promise.resolve("image-3"),
      targets.isCurrent("widget-2"),
      (id) => chosen.push(id),
    );
    expect(chosen).toEqual(["image-3"]);
  });

  it("an answer for a target shown again after another is not applied: A, then B, then A (#1035)", async () => {
    const pending = pendingEdits();
    const track = <V>(work: Promise<V>, isCurrent?: () => boolean) =>
      pending.track(work, isCurrent);
    const targets = liveTargets();
    targets.show("slide-a");
    const chosen: string[] = [];
    let uploaded!: (id: string) => void;
    const upload = applyWhileCurrent(
      track,
      new Promise<string>((resolve) => (uploaded = resolve)),
      targets.isCurrent("slide-a"),
      (id) => chosen.push(id),
    );
    expect(pending.count).toBe(1);
    targets.show("slide-b");
    targets.show("slide-a");
    // Slide A again, but not the showing the upload was started in.
    expect(pending.count).toBe(0);
    uploaded("image-1");
    await upload;
    expect(chosen).toEqual([]);
    // The same target shown on every render is no change: still current.
    targets.show("slide-a");
    await applyWhileCurrent(
      track,
      Promise.resolve("image-2"),
      targets.isCurrent("slide-a"),
      (id) => chosen.push(id),
    );
    expect(chosen).toEqual(["image-2"]);
  });

  it("applies an answer before it stops counting: what waits for the count finds it in the draft (#1455)", async () => {
    const pending = pendingEdits();
    const track = <V>(work: Promise<V>, isCurrent?: () => boolean) =>
      pending.track(work, isCurrent);
    const draft: string[] = [];
    // What Save (enabled again) or a save held up would see.
    const seenAtSettle: string[][] = [];
    pending.subscribe(() => {
      if (pending.count === 0) seenAtSettle.push([...draft]);
    });
    let answer!: (columns: string) => void;
    const check = applyWhileCurrent(
      track,
      new Promise<string>((resolve) => (answer = resolve)),
      () => true,
      (columns) => draft.push(columns),
    );
    expect(pending.count).toBe(1);
    answer("id, email");
    await check;
    expect(seenAtSettle).toEqual([["id, email"]]);
  });
});
