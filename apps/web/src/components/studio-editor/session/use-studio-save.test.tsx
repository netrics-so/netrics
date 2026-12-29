// @vitest-environment jsdom
import { useCallback, useReducer, useRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Dashboard, DashboardWidget } from "@netrics/contracts";

import { ApiError } from "@/lib/api";
import {
  createStudioReducer,
  initialStudioState,
  isDirty,
  type StudioAction,
  type StudioProblem,
} from "@/lib/studio-document";
import type { BindableTable } from "@/lib/studio-tables";

import { deferred, renderHook } from "../test-hook";
import { formulaDraftKey } from "@/lib/studio-document";

import {
  columnCurrencyBox,
  columnCurrencyId,
  columnFormatKey,
} from "../inspector/fields/rows-columns";
import { identityOf } from "../inspector/fields/measure-formats";
import { liveUnfinished, unfinishedTexts } from "./unfinished-texts";
import { useStudioSave } from "./use-studio-save";

// The Studio's session (web UI redesign, stage 5): save, save as a
// copy, load the saved version and discard, pinned on the hook before the
// bar is rebuilt. The requests are held back or refused by the test; the
// questions are answered by it.

const api = vi.hoisted(() => ({
  saveDashboard: vi.fn(),
  createDashboard: vi.fn(),
  loadDashboard: vi.fn(),
}));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  ...api,
}));
const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const asked = vi.hoisted(() => ({
  questions: [] as Array<{ title: string; resolve: (yes: boolean) => void }>,
}));
const notices = vi.hoisted(() => ({ titles: [] as string[] }));
vi.mock("@/lib/notify/notify-provider", () => ({
  useNotify: () => (notice: { title: string }) => {
    notices.titles.push(notice.title);
    return { update: () => {}, dismiss: () => {} };
  },
}));
vi.mock("@/components/confirm-dialog", () => ({
  useConfirmation: () => ({
    ask: (question: { title: string }) =>
      new Promise<boolean>((resolve) =>
        asked.questions.push({ title: question.title, resolve }),
      ),
    dialog: null,
  }),
}));

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const WS = ID(99);
const TABLE = ID(80);

const tables: BindableTable[] = [
  {
    id: TABLE,
    name: "Customers",
    kind: "manual",
    fields: [
      { id: "id", name: "ID", type: "string", nullable: false },
      {
        id: "email",
        name: "Email",
        type: "string",
        nullable: true,
        classification: "personal",
      },
      {
        id: "phone",
        name: "Phone",
        type: "string",
        nullable: true,
        classification: "personal",
      },
    ],
    generationId: null,
    rowCount: 3,
    schemaVersion: 1,
    aggregated: false,
    expiresAt: null,
    connectionId: null,
  },
];

const rows: DashboardWidget = {
  type: "rows",
  id: ID(21),
  x: 0,
  y: 0,
  w: 6,
  h: 4,
  title: null,
  options: {},
  binding: {
    source: { table: { ref: TABLE } },
    columns: [{ id: "id" }, { id: "email" }, { id: "phone" }],
    sort: { columnId: "id", direction: "asc" },
    limit: 10,
    exclusions: [],
    // Confirmed before: only the field the server names is asked for.
    personalFields: ["phone"],
  },
} as DashboardWidget;

const slide = (n: number, widgets: DashboardWidget[] = []) => ({
  id: ID(n),
  name: null,
  durationSeconds: null,
  enabled: true,
  background: null,
  logoImageId: null,
  scope: {},
  widgets,
  position: n,
  layouts: [],
  formatWarnings: [],
});

const dashboard: Dashboard = {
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
  slides: [slide(2), slide(3, [rows])],
  tiles: [],
};

let next = 1000;
const reducer = createStudioReducer(() => ID(next++));
const actions: StudioAction[] = [];

/** The draft's problems as the Studio would find them (none by default). */
let draftProblems: StudioProblem[] = [];

/** The editor's state around the hook, as `StudioEditor` keeps it. */
function useEditor() {
  const [state, apply] = useReducer(reducer, dashboard, (initial) =>
    initialStudioState(initial, "en"),
  );
  const dispatch = useCallback((action: StudioAction) => {
    actions.push(action);
    apply(action);
  }, []);
  const [unfinished] = useState(unfinishedTexts);
  const heading = useRef<HTMLHeadingElement>(null);
  const session = useStudioSave({
    workspaceId: WS,
    state,
    dispatch,
    problems: draftProblems,
    unfinished,
    catalog: { models: [] },
    tableCatalog: { tables },
    dirty:
      isDirty(state) ||
      liveUnfinished(unfinished.items, state.draft.slides).length > 0,
    heading,
  });
  return { state, dispatch, session, unfinished, heading };
}

let hook: Awaited<ReturnType<typeof mount>> | null = null;
// The Studio's heading, which takes the focus when nothing else can.
const mount = () =>
  renderHook(useEditor, undefined, {
    show: (result) => (
      <h1 tabIndex={-1} ref={result.heading}>
        Overview
      </h1>
    ),
  });

beforeEach(() => {
  draftProblems = [];
  actions.length = 0;
  asked.questions.length = 0;
  notices.titles.length = 0;
  vi.clearAllMocks();
});
afterEach(async () => {
  await hook?.unmount();
  hook = null;
});

/** Mounts the editor with a renamed draft (dirty). */
async function edited() {
  hook = await mount();
  await hook.run(() =>
    hook!.current().dispatch({ type: "rename", name: "Renamed" }),
  );
  expect(hook.current().state.draft.name).toBe("Renamed");
  return hook;
}

const refusal = () =>
  new ApiError(400, "rows_personal_field_unconfirmed", {
    widgetId: rows.id,
    personalColumns: ["email"],
    personalFieldIds: ["email"],
  });

const rowsOf = (state: ReturnType<typeof useEditor>["state"]) =>
  state.draft.slides[1]!.widgets[0] as Extract<
    DashboardWidget,
    { type: "rows" }
  >;

describe("useStudioSave", () => {
  it("a 409 version_conflict sets the conflict and keeps the draft (#1022)", async () => {
    const view = await edited();
    api.saveDashboard.mockRejectedValue(new ApiError(409, "version_conflict"));
    expect(view.current().session.conflict).toBe(false);
    await view.run(() => view.current().session.save());
    expect(api.saveDashboard).toHaveBeenCalledOnce();
    expect(view.current().session.conflict).toBe(true);
    expect(view.current().session.refused).toBeNull();
    expect(view.current().state.draft.name).toBe("Renamed");
    expect(view.current().state.version).toBe(3);
    expect(actions.some((action) => action.type === "saved")).toBe(false);
  });

  for (const request of ["save", "saveAsCopy"] as const) {
    it(`a refusal for personal fields selects the slide and the widget, asks, and confirms only the asked fields while the widget still shows the refused source and columns (${request}, #948)`, async () => {
      const view = await edited();
      api.saveDashboard.mockRejectedValue(refusal());
      api.createDashboard.mockRejectedValue(refusal());
      expect(view.current().state.selectedSlideId).toBe(ID(2));
      await view.run(() => view.current().session[request]());
      // Its slide, then the widget, then the question.
      expect(view.current().state.selectedSlideId).toBe(ID(3));
      expect(view.current().state.selectedWidgetId).toBe(rows.id);
      expect(asked.questions.map((question) => question.title)).toEqual([
        "Show personal fields on screens?",
      ]);
      await view.run(() => asked.questions[0]!.resolve(true));
      // Only the field the question asked for joins the confirmed ones.
      const confirm = actions.find(
        (action) => action.type === "confirmPersonalFields",
      );
      expect(confirm).toMatchObject({ widgetId: rows.id, fields: ["email"] });
      expect(rowsOf(view.current().state).binding.personalFields).toEqual([
        "phone",
        "email",
      ]);
      // Not a banner: a notice says what to do (#1035 item 4).
      expect(view.current().session.refused).toBeNull();
      expect(notices.titles).toEqual([
        request === "save"
          ? "Confirmed. Save again."
          : "Confirmed. Choose Save mine as a copy again.",
      ]);
      expect(router.push).not.toHaveBeenCalled();
    });

    it(`while the personal-field question is open nothing is saving: the state is not "Saving…" (${request}, #1455)`, async () => {
      const view = await edited();
      const answer = deferred<never>();
      api.saveDashboard.mockReturnValue(answer.promise);
      api.createDashboard.mockReturnValue(answer.promise);
      await view.run(() => view.current().session[request]());
      // The request is out: saving.
      expect(view.current().session.saving).toBe(true);
      await view.run(() => answer.reject(refusal()));
      expect(asked.questions).toHaveLength(1);
      expect(view.current().session.saving).toBe(false);
      expect(view.current().state.frozen ?? false).toBe(false);
      await view.run(() => asked.questions[0]!.resolve(false));
      expect(view.current().session.saving).toBe(false);
    });

    it(`a confirmation is dropped when the widget's columns changed while it was asked (${request}, #948)`, async () => {
      const view = await edited();
      api.saveDashboard.mockRejectedValue(refusal());
      api.createDashboard.mockRejectedValue(refusal());
      await view.run(() => view.current().session[request]());
      expect(asked.questions).toHaveLength(1);
      // Another column list than the one the server refused.
      await view.run(() =>
        view.current().dispatch({
          type: "updateWidget",
          widgetId: rows.id,
          patch: {
            binding: {
              ...rowsOf(view.current().state).binding,
              columns: [{ id: "id" }, { id: "email" }],
            },
          },
        }),
      );
      await view.run(() => asked.questions[0]!.resolve(true));
      expect(
        actions.some((action) => action.type === "confirmPersonalFields"),
      ).toBe(false);
      expect(rowsOf(view.current().state).binding.personalFields).toEqual([
        "phone",
      ]);
      const refused = view.current().session.refused;
      expect(refused?.kind === "server" ? refused.message : null).toContain(
        "This widget shows personal fields.",
      );
    });
  }

  for (const request of ["save", "saveAsCopy"] as const)
    for (const earlier of ["unreachable", "server"] as const)
      it(`a confirmed personal-field refusal clears an earlier ${earlier === "unreachable" ? "Could not reach netrics" : "server refusal"} banner (${request})`, async () => {
        const view = await edited();
        const first =
          earlier === "unreachable"
            ? new TypeError("Failed to fetch")
            : new ApiError(403, "forbidden");
        api.saveDashboard.mockRejectedValue(first);
        api.createDashboard.mockRejectedValue(first);
        await view.run(() => view.current().session[request]());
        // The banner says what failed first.
        if (earlier === "unreachable")
          expect(view.current().session.unreachable).toBe(true);
        else
          expect(view.current().session.refused).toMatchObject({
            kind: "server",
          });
        api.saveDashboard.mockRejectedValue(refusal());
        api.createDashboard.mockRejectedValue(refusal());
        await view.run(() => view.current().session[request]());
        await view.run(() => asked.questions[0]!.resolve(true));
        // Confirmed: the notice says what to do, and no banner says
        // something that is no longer true.
        expect(notices.titles).toHaveLength(1);
        expect(view.current().session.unreachable).toBe(false);
        expect(view.current().session.refused).toBeNull();
        expect(view.current().session.conflict).toBe(false);
      });

  it("a confirmed personal-field refusal of the copy leaves an earlier conflict standing", async () => {
    const view = await edited();
    api.saveDashboard.mockRejectedValue(new ApiError(409, "version_conflict"));
    await view.run(() => view.current().session.save());
    expect(view.current().session.conflict).toBe(true);
    // Save mine as a copy: the copy is refused for personal fields, and
    // the person confirms them.
    api.createDashboard.mockRejectedValue(refusal());
    await view.run(() => view.current().session.saveAsCopy());
    await view.run(() => asked.questions[0]!.resolve(true));
    expect(notices.titles).toHaveLength(1);
    // Only Load theirs or a save settles the conflict.
    expect(view.current().session.conflict).toBe(true);
  });

  it("the draft is frozen while saving and unfrozen after, on success and failure", async () => {
    const view = await edited();
    const answer = deferred<{ dashboard: Dashboard }>();
    api.saveDashboard.mockReturnValue(answer.promise);
    await view.run(() => view.current().session.save());
    expect(view.current().state.frozen).toBe(true);
    expect(view.current().session.frozen).toBe(true);
    expect(view.current().session.saving).toBe(true);
    // An edit while frozen does not change the draft.
    await view.run(() =>
      view.current().dispatch({ type: "rename", name: "Meanwhile" }),
    );
    expect(view.current().state.draft.name).toBe("Renamed");
    await view.run(() =>
      answer.resolve({
        dashboard: { ...dashboard, name: "Renamed", version: 4 },
      }),
    );
    expect(view.current().state.frozen).toBe(false);
    expect(view.current().session.saving).toBe(false);
    expect(view.current().state.version).toBe(4);

    // A failure: unfrozen too, the draft the user's again.
    await view.run(() =>
      view.current().dispatch({ type: "rename", name: "Again" }),
    );
    const failed = deferred<never>();
    api.saveDashboard.mockReturnValue(failed.promise);
    await view.run(() => view.current().session.save());
    expect(view.current().state.frozen).toBe(true);
    await view.run(() => failed.reject(new ApiError(500, "internal")));
    expect(view.current().state.frozen).toBe(false);
    expect(view.current().session.saving).toBe(false);
    expect(view.current().state.draft.name).toBe("Again");
    expect(view.current().session.refused).toMatchObject({ kind: "server" });
  });

  it("a save ends the dormant held texts with the history: none is left to come back with a later edit", async () => {
    const view = await edited();
    // A code held for a value the draft no longer has: dormant.
    await view.run(() =>
      view.current().unfinished.set({
        key: "field:w:format:value:gone",
        widgetId: rows.id,
        slideId: null,
        tab: "style",
        fieldId: "box",
        text: "EU",
        label: "Fee: currency code",
        live: () => false,
      }),
    );
    api.saveDashboard.mockResolvedValue({
      dashboard: { ...dashboard, name: "Renamed", version: 4 },
    });
    await view.run(() => view.current().session.save());
    expect(view.current().state.version).toBe(4);
    expect(view.current().unfinished.items).toEqual([]);
  });

  it("a failed save keeps them: Undo can still bring their fields back", async () => {
    const view = await edited();
    await view.run(() =>
      view.current().unfinished.set({
        key: "field:w:format:value:gone",
        widgetId: rows.id,
        slideId: null,
        tab: "style",
        fieldId: "box",
        text: "EU",
        label: "Fee: currency code",
        live: () => false,
      }),
    );
    api.saveDashboard.mockRejectedValue(new ApiError(500, "internal"));
    await view.run(() => view.current().session.save());
    expect(view.current().unfinished.items).toHaveLength(1);
  });

  it("a pending check refuses Save, Discard, Load theirs and the copy (#1022)", async () => {
    const view = await edited();
    const check = deferred<void>();
    // The chip hears the check start (#1035 item 2).
    expect(view.current().session.waiting).toBe(false);
    await view.run(() => view.current().session.pending.track(check.promise));
    expect(view.current().session.waiting).toBe(true);
    for (const action of [
      "save",
      "saveAsCopy",
      "discard",
      "loadTheirs",
    ] as const) {
      await view.run(() => view.current().session[action]());
    }
    // Load theirs asks first (a dirty draft is lost), then waits too.
    expect(asked.questions.map((question) => question.title)).toEqual([
      "Load the saved version?",
    ]);
    await view.run(() => asked.questions[0]!.resolve(true));
    expect(api.saveDashboard).not.toHaveBeenCalled();
    expect(api.createDashboard).not.toHaveBeenCalled();
    expect(api.loadDashboard).not.toHaveBeenCalled();
    expect(actions.some((action) => action.type === "discard")).toBe(false);
    expect(view.current().state.draft.name).toBe("Renamed");
    // Nothing said beyond Save's reason and the chip: no banner.
    expect(view.current().session.refused).toBeNull();
    // Answered: Save goes through.
    await view.run(() => check.resolve());
    expect(view.current().session.waiting).toBe(false);
    api.saveDashboard.mockResolvedValue({
      dashboard: { ...dashboard, name: "Renamed", version: 4 },
    });
    await view.run(() => view.current().session.save());
    expect(api.saveDashboard).toHaveBeenCalledOnce();
  });

  for (const request of ["save", "saveAsCopy"] as const)
    it(`${request} refuses while the draft has a problem, says so and sends nothing`, async () => {
      draftProblems = [
        { slideId: null, widgetId: null, message: "Enter a name." },
      ];
      const view = await edited();
      await view.run(() => view.current().session[request]());
      expect(api.saveDashboard).not.toHaveBeenCalled();
      expect(api.createDashboard).not.toHaveBeenCalled();
      expect(router.push).not.toHaveBeenCalled();
      expect(view.current().session.refused).toEqual({ kind: "problems" });
    });

  describe("unfinished texts and formula drafts (inventory 12)", () => {
    const formula = {
      key: formulaDraftKey(rows),
      widgetId: rows.id,
      slideId: ID(3),
      tab: "data" as const,
      fieldId: "",
      text: "team = 'Re",
      label: "Teams (rows)",
    };
    const text = {
      key: `field:${rows.id}:limit`,
      widgetId: rows.id,
      slideId: ID(3),
      tab: "style" as const,
      fieldId: "rows-limit",
      text: "1.",
      label: "Rows",
    };
    for (const request of ["save", "saveAsCopy"] as const)
      for (const entry of [formula, text])
        it(`${request} refuses on ${entry === formula ? "a formula draft" : "an unfinished text"}, names it and sends nothing`, async () => {
          const view = await edited();
          await view.run(() => view.current().unfinished.set(entry));
          await view.run(() => view.current().session[request]());
          expect(api.saveDashboard).not.toHaveBeenCalled();
          expect(api.createDashboard).not.toHaveBeenCalled();
          expect(view.current().session.refused).toEqual({ kind: "problems" });
          // Cleared, the request goes out.
          api.saveDashboard.mockResolvedValue({
            dashboard: { ...dashboard, name: "Renamed", version: 4 },
          });
          api.createDashboard.mockResolvedValue({
            dashboard: { ...dashboard, id: ID(50) },
          });
          await view.run(() => view.current().unfinished.clear(entry.key));
          await view.run(() => view.current().session[request]());
          expect(
            request === "save" ? api.saveDashboard : api.createDashboard,
          ).toHaveBeenCalledOnce();
        });
  });

  it("a partial currency code in a rows column refuses Save through the registry (the DOM check removed)", async () => {
    const view = await edited();
    await view.run(() =>
      view.current().dispatch({
        type: "updateWidget",
        widgetId: rows.id,
        patch: {
          binding: {
            ...rowsOf(view.current().state).binding,
            columns: [{ id: "id", format: { kind: "currency" } }],
            sort: { columnId: "id", direction: "asc" },
          },
        },
      }),
    );
    await view.run(() =>
      view
        .current()
        .unfinished.set(
          columnFormatText(
            rows.id,
            rowsOf(view.current().state).binding.columns[0]!,
            "EU",
          ),
        ),
    );
    await view.run(() => view.current().session.save());
    expect(api.saveDashboard).not.toHaveBeenCalled();
    // The registry refuses, with the banner that lists it: no page markup
    // is asked (the old format editor's DOM check is gone).
    expect(view.current().session.refused).toEqual({ kind: "problems" });
    expect(
      liveUnfinished(
        view.current().unfinished.items,
        view.current().state.draft.slides,
      ).map((entry) => entry.label),
    ).toEqual(["ID: currency code"]);
    // Its column removed, the code holds nothing up: the save goes out.
    api.saveDashboard.mockResolvedValue({
      dashboard: { ...dashboard, name: "Renamed", version: 4 },
    });
    await view.run(() =>
      view.current().dispatch({
        type: "updateWidget",
        widgetId: rows.id,
        patch: {
          binding: {
            ...rowsOf(view.current().state).binding,
            columns: [{ id: "email" }],
            sort: { columnId: "email", direction: "asc" },
          },
        },
      }),
    );
    await view.run(() => view.current().session.save());
    expect(api.saveDashboard).toHaveBeenCalledOnce();
  });

  describe("the conflict banner's own buttons", () => {
    /** A conflict on the renamed draft: the second Save answered 409. */
    async function inConflict() {
      const view = await edited();
      api.saveDashboard.mockRejectedValue(
        new ApiError(409, "version_conflict"),
      );
      await view.run(() => view.current().session.save());
      expect(view.current().session.conflict).toBe(true);
      expect(view.current().session.attempt).toBe(1);
      return view;
    }

    it("a copy refused for an unfinished text keeps the conflict and says why there", async () => {
      const view = await inConflict();
      await view.run(() =>
        view.current().unfinished.set({
          key: `field:${rows.id}:limit`,
          widgetId: rows.id,
          slideId: ID(3),
          tab: "style",
          fieldId: "rows-limit",
          text: "1.",
          label: "Rows",
        }),
      );
      await view.run(() => view.current().session.saveAsCopy());
      const { session } = view.current();
      expect(session.conflict).toBe(true);
      expect(session.refused).toEqual({ kind: "problems" });
      expect(session.failedAction).toBe("copy");
      // The focus stays on the pressed button.
      expect(session.attempt).toBe(1);
      expect(api.createDashboard).not.toHaveBeenCalled();
    });

    it("a copy refused by the server keeps the conflict with the server's word", async () => {
      const view = await inConflict();
      api.createDashboard.mockRejectedValue(new ApiError(403, "forbidden"));
      await view.run(() => view.current().session.saveAsCopy());
      const { session } = view.current();
      expect(session.conflict).toBe(true);
      expect(session.refused).toMatchObject({ kind: "server" });
      expect(session.failedAction).toBe("copy");
      expect(session.attempt).toBe(1);
      expect(session.saving).toBe(false);
    });

    it("a copy that cannot reach netrics keeps the conflict and says so", async () => {
      const view = await inConflict();
      api.createDashboard.mockRejectedValue(new TypeError("Failed to fetch"));
      await view.run(() => view.current().session.saveAsCopy());
      const { session } = view.current();
      expect(session.conflict).toBe(true);
      expect(session.unreachable).toBe(true);
      expect(session.failedAction).toBe("copy");
      expect(session.attempt).toBe(1);
    });

    it("a failed Load theirs keeps the conflict and says so", async () => {
      const view = await inConflict();
      api.loadDashboard.mockRejectedValue(
        new ApiError(404, "dashboard_not_found"),
      );
      await view.run(() => view.current().session.loadTheirs());
      await view.run(() => asked.questions[0]!.resolve(true));
      const { session } = view.current();
      expect(session.conflict).toBe(true);
      expect(session.refused).toMatchObject({ kind: "server" });
      expect(session.failedAction).toBe("reload");
      expect(session.attempt).toBe(1);
    });
  });

  describe("the focus after an answer", () => {
    it("Load theirs: its banner goes, the focus goes to the heading", async () => {
      const view = await edited();
      api.saveDashboard.mockRejectedValue(
        new ApiError(409, "version_conflict"),
      );
      await view.run(() => view.current().session.save());
      api.loadDashboard.mockResolvedValue({
        dashboard: { ...dashboard, name: "Theirs", version: 4 },
      });
      // The banner's button had the focus; it goes with the banner.
      (document.activeElement as HTMLElement | null)?.blur();
      await view.run(() => view.current().session.loadTheirs());
      await view.run(() => asked.questions[0]!.resolve(true));
      await view.flush();
      expect(view.current().state.draft.name).toBe("Theirs");
      expect(document.activeElement?.tagName).toBe("H1");
    });

    it("Cmd/Ctrl+S from a field: the field has the focus again after the save", async () => {
      const view = await edited();
      const field = document.createElement("input");
      document.body.append(field);
      field.focus();
      const answer = deferred<{ dashboard: Dashboard }>();
      api.saveDashboard.mockReturnValue(answer.promise);
      await view.run(() => view.current().session.save());
      // The regions turn inert while saving: the browser takes the focus.
      field.blur();
      expect(document.activeElement).toBe(document.body);
      await view.run(() =>
        answer.resolve({
          dashboard: { ...dashboard, name: "Renamed", version: 4 },
        }),
      );
      await view.flush();
      expect(document.activeElement).toBe(field);
      field.remove();
    });

    it("a field gone meanwhile: the heading", async () => {
      const view = await edited();
      const field = document.createElement("input");
      document.body.append(field);
      field.focus();
      const answer = deferred<{ dashboard: Dashboard }>();
      api.saveDashboard.mockReturnValue(answer.promise);
      await view.run(() => view.current().session.save());
      field.remove();
      await view.run(() =>
        answer.resolve({
          dashboard: { ...dashboard, name: "Renamed", version: 4 },
        }),
      );
      await view.flush();
      expect(document.activeElement?.tagName).toBe("H1");
    });
  });

  it("Try again keeps the banner until the answer, then clears it", async () => {
    const view = await edited();
    api.saveDashboard.mockRejectedValue(new TypeError("Failed to fetch"));
    await view.run(() => view.current().session.save());
    expect(view.current().session.unreachable).toBe(true);
    const answer = deferred<{ dashboard: Dashboard }>();
    api.saveDashboard.mockReturnValue(answer.promise);
    await view.run(() => view.current().session.save());
    // While it runs: the banner stays (its button disabled with Saving…).
    expect(view.current().session.saving).toBe(true);
    expect(view.current().session.unreachable).toBe(true);
    await view.run(() =>
      answer.resolve({
        dashboard: { ...dashboard, name: "Renamed", version: 4 },
      }),
    );
    expect(view.current().session.unreachable).toBe(false);
    expect(view.current().session.saving).toBe(false);
  });

  it("saves nothing clean or offline, as Save's reasons say", async () => {
    hook = await mount();
    await hook.run(() => hook!.current().session.save());
    expect(api.saveDashboard).not.toHaveBeenCalled();
    await hook.run(() =>
      hook!.current().dispatch({ type: "rename", name: "Renamed" }),
    );
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    try {
      await hook.run(() => hook!.current().session.save());
      expect(api.saveDashboard).not.toHaveBeenCalled();
      expect(hook.current().session.unreachable).toBe(false);
    } finally {
      online.mockRestore();
    }
  });
});

/**
 * The entry a rows column's format field registers for a partial code
 * (`rows-columns.tsx`): keyed by the column object, as the field keys it.
 */
function columnFormatText(
  widgetId: string,
  column: { id: string },
  text: string,
) {
  const identity = identityOf(column);
  return {
    key: columnFormatKey(widgetId, identity),
    widgetId,
    slideId: ID(3),
    tab: "data" as const,
    fieldId: columnCurrencyId(widgetId, column.id),
    text,
    label: "ID: currency code",
    live: (widget: unknown) => columnCurrencyBox(widget, identity),
  };
}
