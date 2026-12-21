import { describe, expect, it } from "vitest";

import {
  dismiss,
  EMPTY_QUEUE,
  NOTICE_MS,
  push,
  timesOut,
  update,
  type Notice,
  type QueueState,
} from "./notice-queue";

const notice = (title: string, kind: Notice["kind"] = "success"): Notice => ({
  kind,
  title,
});

/** Pushes notices in order; the state and their ids. */
function pushAll(titles: string[], from: QueueState = EMPTY_QUEUE) {
  let state = from;
  const ids: number[] = [];
  for (const title of titles) {
    const pushed = push(state, notice(title));
    state = pushed.state;
    ids.push(pushed.id);
  }
  return { state, ids };
}

const titles = (state: QueueState) => ({
  current: state.current?.notice.title ?? null,
  waiting: state.waiting.map((entry) => entry.notice.title),
});

describe("notice queue", () => {
  it("starts empty", () => {
    expect(EMPTY_QUEUE).toEqual({ current: null, waiting: [], nextId: 1 });
    expect(NOTICE_MS).toBe(5000);
  });

  it("shows the first notice and queues the rest in order", () => {
    const { state, ids } = pushAll(["a", "b", "c"]);
    expect(titles(state)).toEqual({ current: "a", waiting: ["b", "c"] });
    expect(new Set(ids).size).toBe(3);
    expect(state.current!.id).toBe(ids[0]);
  });

  it("dismissing the current notice promotes the next", () => {
    const { state, ids } = pushAll(["a", "b", "c"]);
    const next = dismiss(state, ids[0]!);
    expect(titles(next)).toEqual({ current: "b", waiting: ["c"] });
    expect(next.current!.id).toBe(ids[1]);
    expect(titles(dismiss(dismiss(next, ids[1]!), ids[2]!))).toEqual({
      current: null,
      waiting: [],
    });
  });

  it("dismissing a waiting notice removes it without changing the current", () => {
    const { state, ids } = pushAll(["a", "b", "c"]);
    const next = dismiss(state, ids[1]!);
    expect(titles(next)).toEqual({ current: "a", waiting: ["c"] });
    expect(next.current).toBe(state.current);
  });

  it("update replaces the notice in place, current or waiting", () => {
    const { state, ids } = pushAll(["a", "b", "c"]);
    const done: Notice = { kind: "error", title: "A failed", detail: "why" };
    const current = update(state, ids[0]!, done);
    expect(current.current).toEqual({ id: ids[0], notice: done });
    expect(titles(current).waiting).toEqual(["b", "c"]);

    const waiting = update(state, ids[2]!, notice("C!"));
    expect(titles(waiting)).toEqual({ current: "a", waiting: ["b", "C!"] });
    expect(waiting.waiting[1]!.id).toBe(ids[2]);
    // The original state is untouched (pure).
    expect(titles(state)).toEqual({ current: "a", waiting: ["b", "c"] });
  });

  it("update and dismiss with an unknown or already dismissed id return the same state", () => {
    const { state, ids } = pushAll(["a", "b"]);
    expect(update(state, 999, notice("x"))).toBe(state);
    expect(dismiss(state, 999)).toBe(state);
    expect(update(EMPTY_QUEUE, 1, notice("x"))).toBe(EMPTY_QUEUE);
    expect(dismiss(EMPTY_QUEUE, 1)).toBe(EMPTY_QUEUE);

    const after = dismiss(state, ids[0]!);
    expect(update(after, ids[0]!, notice("late"))).toBe(after);
    expect(dismiss(after, ids[0]!)).toBe(after);
  });

  it("never reuses an id, even after the queue emptied", () => {
    const first = push(EMPTY_QUEUE, notice("a"));
    const empty = dismiss(first.state, first.id);
    const second = push(empty, notice("b"));
    expect(second.id).not.toBe(first.id);
    // A handle of the first notice cannot reach the second.
    expect(dismiss(second.state, first.id)).toBe(second.state);
  });

  it("ten pushes then ten dismissals of the current notice show each once, in order", () => {
    const names = Array.from({ length: 10 }, (_, i) => `n${i + 1}`);
    let { state } = pushAll(names);
    const shown: string[] = [];
    while (state.current) {
      shown.push(state.current.notice.title);
      state = dismiss(state, state.current.id);
    }
    expect(shown).toEqual(names);
    expect(state.waiting).toEqual([]);
  });

  it("a sticky notice is not timed out and gives way when update replaces it", () => {
    const sticky: Notice = { kind: "info", title: "ready", sticky: true };
    expect(timesOut(sticky)).toBe(false);
    const pushed = push(EMPTY_QUEUE, sticky);
    const replaced = update(pushed.state, pushed.id, notice("done"));
    expect(replaced.current).toEqual({ id: pushed.id, notice: notice("done") });
    expect(timesOut(replaced.current!.notice)).toBe(true);
    // And it leaves when dismissed, as any other.
    expect(dismiss(pushed.state, pushed.id).current).toBeNull();
  });

  it("info is a kind", () => {
    const info = notice("A new version", "info");
    expect(info.kind).toBe("info");
    expect(timesOut(info)).toBe(true);
    expect(timesOut(notice("busy", "progress"))).toBe(false);
    expect(timesOut(notice("saved"))).toBe(true);
    expect(timesOut(notice("failed", "error"))).toBe(true);
  });

  it("a success and an error pushed behind a sticky notice show at once, and the sticky one returns", () => {
    const sticky: Notice = { kind: "info", title: "ready", sticky: true };
    const pushed = push(EMPTY_QUEUE, sticky);
    let state = pushed.state;
    const saved = push(state, notice("Saved"));
    state = saved.state;
    expect(titles(state)).toEqual({ current: "Saved", waiting: ["ready"] });
    const failed = push(state, notice("Couldn't save", "error"));
    state = failed.state;
    // Non-sticky notices keep their order; the sticky one waits for both.
    expect(titles(state)).toEqual({
      current: "Saved",
      waiting: ["ready", "Couldn't save"],
    });
    state = dismiss(state, saved.id);
    expect(titles(state)).toEqual({
      current: "Couldn't save",
      waiting: ["ready"],
    });
    state = dismiss(state, failed.id);
    expect(titles(state)).toEqual({ current: "ready", waiting: [] });
    expect(state.current!.id).toBe(pushed.id);
  });

  it("a sticky notice behind progress shows once the progress and its result have gone", () => {
    const busy = push(EMPTY_QUEUE, notice("Syncing", "progress"));
    const sticky = push(busy.state, {
      kind: "info",
      title: "ready",
      sticky: true,
    });
    let state = sticky.state;
    expect(titles(state)).toEqual({ current: "Syncing", waiting: ["ready"] });
    state = update(state, busy.id, notice("Synced"));
    expect(titles(state)).toEqual({ current: "Synced", waiting: ["ready"] });
    state = dismiss(state, busy.id);
    expect(titles(state)).toEqual({ current: "ready", waiting: [] });
  });

  it("a notice updated to sticky gives way to the non-sticky ones waiting", () => {
    const first = push(EMPTY_QUEUE, notice("a"));
    const second = push(first.state, notice("b"));
    const state = update(second.state, first.id, {
      kind: "info",
      title: "a, sticky",
      sticky: true,
    });
    expect(titles(state)).toEqual({ current: "b", waiting: ["a, sticky"] });
    expect(titles(dismiss(state, second.id)).current).toBe("a, sticky");
  });
});
