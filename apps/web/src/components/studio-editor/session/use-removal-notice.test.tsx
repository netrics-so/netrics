// @vitest-environment jsdom
import { act, useReducer } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { Dashboard, DashboardWidget } from "@netrics/contracts";

import type { Notice } from "@/lib/notify/notice-queue";
import {
  createStudioReducer,
  initialStudioState,
  isDirty,
  type StudioAction,
} from "@/lib/studio-document";

import { renderHook } from "../test-hook";
import { useRemovalNoticeFor } from "./use-removal-notice";

// Undo from a notice out of context (web UI redesign, stage 5, Task 8;
// Review Focus 2): a deletion's notice undoes exactly that deletion, or
// shows no Undo any more; never another step, never on another draft.

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const widget = (n: number): DashboardWidget => ({
  type: "text",
  id: ID(n),
  x: 0,
  y: n * 2,
  w: 4,
  h: 2,
  title: `Text ${n}`,
  text: "Hello",
  options: { size: "body", align: "start" },
});

const dashboard = {
  id: ID(1),
  name: "Overview",
  projectId: null,
  version: 3,
  createdAt: "2026-10-01T00:00:00.000Z",
  updatedAt: "2026-10-01T00:00:00.000Z",
  archivedAt: null,
  settings: {
    showHeader: true,
    autoAdvance: true,
    defaultSlideSeconds: 20,
    transition: "fade",
    themeBuiltin: "netrics_dark",
    themeId: null,
    accentColor: null,
    logoImageId: null,
  },
  primaryFormat: "16x9",
  slides: [
    {
      id: ID(2),
      position: 0,
      name: null,
      durationSeconds: null,
      enabled: true,
      background: null,
      logoImageId: null,
      scope: {},
      widgets: [widget(11), widget(12)],
      layouts: [],
      formatWarnings: [],
    },
  ],
  tiles: [],
} as unknown as Dashboard;

let next = 1000;
const reducer = createStudioReducer(() => ID(next++));

/** The notices shown, with every update and the dismissal each got. */
type Shown = { notice: Notice; updates: Notice[]; dismissed: boolean };
let shown: Shown[] = [];
const notify = (notice: Notice) => {
  const entry: Shown = { notice, updates: [], dismissed: false };
  shown.push(entry);
  return {
    update: (changed: Notice) => entry.updates.push(changed),
    dismiss: () => {
      entry.dismissed = true;
    },
  };
};

/** Every action the hook dispatches (its Undo), beside the editor's own. */
const fromNotice: StudioAction[] = [];

function useEditor() {
  const [state, apply] = useReducer(reducer, dashboard, (initial) =>
    initialStudioState(initial, "en"),
  );
  const removed = useRemovalNoticeFor(
    state,
    (action) => {
      fromNotice.push(action);
      apply(action);
    },
    notify,
  );
  return { state, dispatch: apply, removed };
}

let view: Awaited<ReturnType<typeof mount>> | null = null;
const mount = async () => {
  const hook = await renderHook(useEditor, undefined);
  view = hook;
  return hook;
};
beforeEach(() => {
  shown = [];
  fromNotice.length = 0;
});
afterEach(async () => {
  await view?.unmount();
  view = null;
});

type Hook = Awaited<ReturnType<typeof mount>>;

const widgets = (hook: Hook) =>
  hook.current().state.draft.slides[0]!.widgets.map((entry) => entry.id);

/** Removes with `action` and says so, in one event; the notice or null. */
async function remove(hook: Hook, action: StudioAction, text: string) {
  const before = shown.length;
  // One event, as a click handler: React renders it before any timer.
  act(() => {
    hook.current().dispatch(action);
    hook.current().removed({ text });
  });
  await hook.flush();
  return shown.length > before ? shown.at(-1)! : null;
}

/** Deletes widget 11 and says so with the notice. */
async function deleteWidget(hook: Hook, id = 11) {
  const entry = await remove(
    hook,
    { type: "deleteWidget", widgetId: ID(id) },
    "Widget deleted.",
  );
  expect(entry).not.toBeNull();
  return entry!;
}

/** Presses the notice's Undo, as the search pill does. */
async function press(hook: Hook, entry: Shown) {
  await hook.run(() => entry.notice.action!.onAction());
}

const edit = (hook: Hook, action: StudioAction) =>
  hook.run(() => hook.current().dispatch(action));

const quiet = { kind: "success", title: "Widget deleted." };

describe("useRemovalNotice", () => {
  it("Undo undoes exactly the deletion", async () => {
    const hook = await mount();
    const entry = await deleteWidget(hook);
    expect(widgets(hook)).toEqual([ID(12)]);
    expect(entry.notice).toMatchObject({
      kind: "success",
      title: "Widget deleted.",
      action: { label: "Undo" },
    });
    await press(hook, entry);
    expect(widgets(hook)).toEqual([ID(11), ID(12)]);
    expect(isDirty(hook.current().state)).toBe(false);
  });

  it("a removal that changed nothing raises no notice", async () => {
    const hook = await mount();
    // The only slide cannot be deleted: the reducer refuses it.
    const entry = await remove(
      hook,
      { type: "deleteSlide", slideId: ID(2) },
      "Slide deleted.",
    );
    expect(entry).toBeNull();
    // The next edit is not taken for its step.
    await edit(hook, { type: "rename", name: "Other" });
    expect(shown).toEqual([]);
  });

  it("a removal during a save raises no notice", async () => {
    const hook = await mount();
    await edit(hook, { type: "freeze", frozen: true });
    const entry = await remove(
      hook,
      { type: "deleteWidget", widgetId: ID(11) },
      "Widget deleted.",
    );
    expect(entry).toBeNull();
    expect(widgets(hook)).toEqual([ID(11), ID(12)]);
    await edit(hook, { type: "freeze", frozen: false });
    await edit(hook, { type: "rename", name: "Other" });
    expect(shown).toEqual([]);
  });

  it("after another edit the action is gone and a late press does nothing", async () => {
    const hook = await mount();
    const entry = await deleteWidget(hook);
    await edit(hook, { type: "rename", name: "Other" });
    expect(entry.updates.at(-1)).toEqual(quiet);
    expect(entry.dismissed).toBe(false);
    await press(hook, entry);
    expect(fromNotice).toEqual([]);
    expect(widgets(hook)).toEqual([ID(12)]);
    expect(hook.current().state.draft.name).toBe("Other");
  });

  it("a second press does nothing", async () => {
    const hook = await mount();
    await edit(hook, { type: "rename", name: "Before" });
    const entry = await deleteWidget(hook);
    await press(hook, entry);
    expect(widgets(hook)).toEqual([ID(11), ID(12)]);
    await press(hook, entry);
    expect(fromNotice).toEqual([{ type: "undo" }]);
    expect(hook.current().state.draft.name).toBe("Before");
  });

  it("two removals in a row: only the last one's Undo is live", async () => {
    const hook = await mount();
    const first = await deleteWidget(hook, 11);
    const second = await deleteWidget(hook, 12);
    expect(first.updates.at(-1)).toEqual(quiet);
    await press(hook, first);
    expect(fromNotice).toEqual([]);
    await press(hook, second);
    expect(fromNotice).toEqual([{ type: "undo" }]);
    expect(widgets(hook)).toEqual([ID(12)]);
  });

  it("after Save the notice is gone and Undo is disabled", async () => {
    const hook = await mount();
    const entry = await deleteWidget(hook);
    await edit(hook, { type: "freeze", frozen: true });
    // Pressed while the save runs: nothing (the draft waits for the answer).
    await press(hook, entry);
    expect(fromNotice).toEqual([]);
    await edit(hook, {
      type: "saved",
      dashboard: {
        ...dashboard,
        version: 4,
        slides: [{ ...dashboard.slides[0]!, widgets: [widget(12)] }],
      },
    });
    await edit(hook, { type: "freeze", frozen: false });
    expect(hook.current().state.past).toEqual([]);
    expect(isDirty(hook.current().state)).toBe(false);
  });

  it("a save dismisses a notice that is still showing", async () => {
    const hook = await mount();
    const entry = await deleteWidget(hook);
    await edit(hook, { type: "freeze", frozen: true });
    await edit(hook, {
      type: "saved",
      dashboard: {
        ...dashboard,
        version: 4,
        slides: [{ ...dashboard.slides[0]!, widgets: [widget(12)] }],
      },
    });
    await edit(hook, { type: "freeze", frozen: false });
    expect(entry.dismissed).toBe(true);
    // The pill may still deliver a press: it does nothing.
    await press(hook, entry);
    expect(fromNotice).toEqual([]);
  });

  it("after the Studio unmounts the action is gone and dispatches nothing", async () => {
    const hook = await mount();
    const entry = await deleteWidget(hook);
    await hook.unmount();
    view = null;
    expect(entry.updates.at(-1)).toEqual(quiet);
    entry.notice.action!.onAction();
    expect(fromNotice).toEqual([]);
  });

  it("with a full history (100 steps) another edit disables Undo", async () => {
    const hook = await mount();
    for (let n = 0; n < 100; n += 1)
      await edit(hook, {
        type: "setProject",
        projectId: n % 2 === 0 ? ID(5) : null,
      });
    expect(hook.current().state.past).toHaveLength(100);
    const entry = await deleteWidget(hook);
    expect(hook.current().state.past).toHaveLength(100);
    await edit(hook, { type: "rename", name: "After" });
    // The history's length did not change; the revision did.
    expect(hook.current().state.past).toHaveLength(100);
    await press(hook, entry);
    expect(fromNotice).toEqual([]);
    expect(widgets(hook)).toEqual([ID(12)]);
    expect(hook.current().state.draft.name).toBe("After");
  });
});
