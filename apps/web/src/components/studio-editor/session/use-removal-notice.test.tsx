// @vitest-environment jsdom
import { useReducer } from "react";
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

/** The notices shown, with every update a notice got since. */
type Shown = { notice: Notice; updates: Notice[] };
let shown: Shown[] = [];
const notify = (notice: Notice) => {
  const entry: Shown = { notice, updates: [] };
  shown.push(entry);
  return {
    update: (changed: Notice) => entry.updates.push(changed),
    dismiss: () => {},
  };
};

function useEditor() {
  const [state, dispatch] = useReducer(reducer, dashboard, (initial) =>
    initialStudioState(initial, "en"),
  );
  const removed = useRemovalNoticeFor(state, dispatch, notify);
  return { state, dispatch, removed };
}

let view: Awaited<ReturnType<typeof mount>> | null = null;
const mount = async () => {
  const hook = await renderHook(useEditor, undefined);
  view = hook;
  return hook;
};
beforeEach(() => {
  shown = [];
});
afterEach(async () => {
  await view?.unmount();
  view = null;
});

const widgets = (hook: Awaited<ReturnType<typeof mount>>) =>
  hook.current().state.draft.slides[0]!.widgets.map((entry) => entry.id);

/** Deletes widget 11 and says so with the notice. */
async function deleteWidget(hook: Awaited<ReturnType<typeof mount>>) {
  await hook.run(() => {
    hook.current().dispatch({ type: "deleteWidget", widgetId: ID(11) });
    hook.current().removed({ text: "Widget deleted." });
  });
  expect(widgets(hook)).toEqual([ID(12)]);
  return shown.at(-1)!;
}

/** Presses the notice's Undo, as the search pill does. */
async function press(hook: Awaited<ReturnType<typeof mount>>, entry: Shown) {
  await hook.run(() => entry.notice.action!.onAction());
}

const edit = (hook: Awaited<ReturnType<typeof mount>>, action: StudioAction) =>
  hook.run(() => hook.current().dispatch(action));

describe("useRemovalNotice", () => {
  it("Undo undoes exactly the deletion", async () => {
    const hook = await mount();
    const entry = await deleteWidget(hook);
    expect(entry.notice).toMatchObject({
      kind: "success",
      title: "Widget deleted.",
      action: { label: "Undo" },
    });
    await press(hook, entry);
    expect(widgets(hook)).toEqual([ID(11), ID(12)]);
    expect(isDirty(hook.current().state)).toBe(false);
  });

  it("after another edit the action is disabled", async () => {
    const hook = await mount();
    const entry = await deleteWidget(hook);
    await edit(hook, { type: "rename", name: "Other" });
    // The notice shows no Undo any more.
    expect(entry.updates.at(-1)).toEqual({
      kind: "success",
      title: "Widget deleted.",
    });
    await press(hook, entry);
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
    // The rename before it stays.
    expect(hook.current().state.draft.name).toBe("Before");
  });

  it("after Save it still undoes and the draft is dirty again", async () => {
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
    expect(hook.current().state.version).toBe(4);
    expect(isDirty(hook.current().state)).toBe(false);
    expect(entry.updates).toEqual([]);
    await press(hook, entry);
    expect(widgets(hook)).toEqual([ID(11), ID(12)]);
    expect(isDirty(hook.current().state)).toBe(true);
  });

  it("after the Studio unmounts the action is disabled and dispatches nothing", async () => {
    const hook = await mount();
    const entry = await deleteWidget(hook);
    await hook.unmount();
    view = null;
    expect(entry.updates.at(-1)).toEqual({
      kind: "success",
      title: "Widget deleted.",
    });
    // A late press from the pill (the notice outlived the Studio).
    expect(() => entry.notice.action!.onAction()).not.toThrow();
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
    expect(widgets(hook)).toEqual([ID(12)]);
    expect(hook.current().state.draft.name).toBe("After");
  });
});
