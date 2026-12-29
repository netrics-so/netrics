// @vitest-environment jsdom
import { act, useCallback, useReducer, useRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Dashboard } from "@netrics/contracts";

import { ApiError } from "@/lib/api";
import { renderI18n } from "@/lib/i18n/test-render";
import { studioUpdateNote, studioViewOnlyPath } from "@/lib/store-updates";
import {
  createStudioReducer,
  initialStudioState,
  isDirty,
} from "@/lib/studio-document";

import { renderHook } from "../test-hook";
import { mountI18n } from "@/lib/i18n/test-render";

import {
  StudioProvider,
  type StudioContextValue,
} from "../context/studio-context";
import {
  BANNER_PRIORITY,
  StoreUpdateBanner,
  pickBanner,
  useStudioBanner,
  type BannerKind,
  type ProblemsSlot,
} from "./studio-banner";
import { StudioProblems } from "../inspector/studio-problems";
import { unfinishedTexts } from "./unfinished-texts";
import { useStudioSave } from "./use-studio-save";

/** The problems list the Studio hands the banner. */
const problemsList: ProblemsSlot = (input) => <StudioProblems {...input} />;

// The Studio's one banner (spec "The banner slot", call 9): one at a time, by
// priority; a server's refusal in the reader's language (#24); the
// store-template update (11E, moved here from store-update.test.tsx, its cases
// unchanged in meaning).

const api = vi.hoisted(() => ({ saveDashboard: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  ...api,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));
vi.mock("@/lib/notify/notify-provider", () => ({
  useNotify: () => () => ({ update: () => {}, dismiss: () => {} }),
}));

describe("pickBanner", () => {
  it("conflict over refused over unreachable over lists over store-update", () => {
    expect(BANNER_PRIORITY).toEqual([
      "conflict",
      "refused",
      "unreachable",
      "lists",
      "store-update",
    ]);
    expect(pickBanner(new Set(BANNER_PRIORITY))).toBe("conflict");
    expect(pickBanner(new Set())).toBeNull();
  });

  it("shows the higher of every pair, and each alone", () => {
    BANNER_PRIORITY.forEach((higher, rank) => {
      expect(pickBanner(new Set<BannerKind>([higher]))).toBe(higher);
      for (const lower of BANNER_PRIORITY.slice(rank + 1)) {
        expect(pickBanner(new Set<BannerKind>([lower, higher]))).toBe(higher);
        expect(pickBanner(new Set<BannerKind>([higher, lower]))).toBe(higher);
      }
    });
  });
});

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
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
  slides: [],
  tiles: [],
} as unknown as Dashboard;

const reducer = createStudioReducer(() => ID(500));

/** The editor around the session, in German. */
function useEditor() {
  const [state, apply] = useReducer(reducer, dashboard, (initial) =>
    initialStudioState(initial, "de"),
  );
  const dispatch = useCallback(apply, [apply]);
  const [unfinished] = useState(unfinishedTexts);
  const heading = useRef<HTMLHeadingElement>(null);
  const session = useStudioSave({
    workspaceId: ID(99),
    state,
    dispatch,
    problems: [],
    unfinished,
    catalog: { models: [] },
    tableCatalog: { tables: [] },
    dirty: isDirty(state),
    heading,
  });
  return { dispatch, session };
}

let view: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await view?.unmount();
  view = null;
});

describe("the banner's refusal", () => {
  it("a server refusal in a German Studio shows the API's error in German", async () => {
    const hook = await renderHook(useEditor, undefined, { locale: "de" });
    view = hook;
    await hook.run(() =>
      hook.current().dispatch({ type: "rename", name: "Umsatz" }),
    );
    api.saveDashboard.mockRejectedValue(
      new ApiError(400, "items_dimension_unknown"),
    );
    await hook.run(() => hook.current().session.save());
    expect(hook.current().session.refused).toEqual({
      kind: "server",
      message: "Dieses Feld gibt es im Modell nicht mehr.",
    });
    // It answers Save: the banner takes the focus.
    expect(hook.current().session.attempt).toBe(1);
  });

  it("a save that cannot reach netrics is its own banner, not a refusal", async () => {
    const hook = await renderHook(useEditor, undefined, { locale: "de" });
    view = hook;
    await hook.run(() =>
      hook.current().dispatch({ type: "rename", name: "Umsatz" }),
    );
    api.saveDashboard.mockRejectedValue(new TypeError("Failed to fetch"));
    await hook.run(() => hook.current().session.save());
    expect(hook.current().session.unreachable).toBe(true);
    expect(hook.current().session.refused).toBeNull();
  });
});

describe("store-template updates in the Studio (11E)", () => {
  const REQUEST = "00000000-0000-4000-8000-0000000000f1";
  const href = `/workspaces/w/dashboards/stores/updates/${REQUEST}`;
  it.each([
    [
      "en",
      "The template has an update for this dashboard.",
      "Review the update",
    ],
    ["de", "Die Vorlage hat ein Update für dieses Dashboard.", "Update prüfen"],
  ] as const)(
    "says an update is available and links to it (%s)",
    (locale, text, link) => {
      const html = renderI18n(
        <StoreUpdateBanner update={{ kind: "available", href }} />,
        locale,
      );
      expect(html).toContain(text);
      expect(html).toContain('data-tone="info"');
      expect(html).toMatch(new RegExp(`href="${href}"[^>]*>${link}</a>`));
    },
  );

  it("tells an archived copy from an archived original", () => {
    const install = {
      requestId: REQUEST,
      name: "App portfolio",
      templateVersion: 2,
      latestVersion: 2,
      newerVersion: true,
      updateAvailable: true,
      summary: null,
      error: null,
      dashboardIds: ["original"],
      modelIds: [],
      preparationIds: [],
      openUpdate: null,
      lastUpdate: {
        id: "00000000-0000-4000-8000-0000000000e1",
        requestId: REQUEST,
        fromVersion: 1,
        toVersion: 2,
        createdAt: "2026-11-14T10:00:00.000Z",
        drafts: [],
        dashboards: [
          {
            key: "dashboard:portfolio",
            originalId: "original",
            copyId: "copy",
            swappedAt: "2026-11-14T11:00:00.000Z",
            swappedBackAt: "2026-11-14T12:00:00.000Z",
            ready: false,
          },
        ],
      },
    };
    const archivedAt = "2026-11-14T12:00:00.000Z";
    expect(studioUpdateNote([install], { id: "copy", archivedAt })).toEqual({
      kind: "archivedCopy",
      requestId: REQUEST,
    });
    expect(studioUpdateNote([install], { id: "original", archivedAt })).toEqual(
      { kind: "archived", requestId: REQUEST },
    );
    const copy = renderI18n(
      <StoreUpdateBanner update={{ kind: "archivedCopy", href }} />,
    );
    expect(copy).toContain(
      "This updated copy is archived because you switched back. Swap it in again from the update page.",
    );
    expect(
      renderI18n(
        <StoreUpdateBanner update={{ kind: "archivedCopy", href }} />,
        "de",
      ),
    ).toContain("Diese aktualisierte Kopie ist archiviert");
  });

  it("keeps an archived original out of the Studio: it opens read-only", () => {
    const dashboard = { id: "d1", archivedAt: null };
    expect(studioViewOnlyPath("w", dashboard)).toBeNull();
    expect(
      studioViewOnlyPath("w", {
        ...dashboard,
        archivedAt: "2026-11-14T10:00:00.000Z",
      }),
    ).toBe("/workspaces/w/dashboards/d1");
  });

  it("marks the updated copy and an archived original", () => {
    expect(
      renderI18n(<StoreUpdateBanner update={{ kind: "copy", href }} />),
    ).toContain("This is the updated copy.");
    const archived = renderI18n(
      <StoreUpdateBanner update={{ kind: "archived", href }} />,
    );
    expect(archived).toContain("Archived while its updated copy");
    expect(archived).toMatch(/>Open the update<\/a>/);
  });
});

describe("the conflict banner says what its own buttons met", () => {
  function Probe() {
    return <>{useStudioBanner(problemsList)}</>;
  }
  const cases = [
    {
      name: "a copy that could not reach netrics",
      session: { failedAction: "copy", unreachable: true, refused: null },
      text: "netrics cannot be reached. The copy was not saved.",
    },
    {
      name: "a copy the server refused",
      session: {
        failedAction: "copy",
        unreachable: false,
        refused: { kind: "server", message: "Your role cannot do this." },
      },
      text: "The copy was not saved: Your role cannot do this.",
    },
    {
      name: "a copy refused for an unfinished text",
      session: {
        failedAction: "copy",
        unreachable: false,
        refused: { kind: "problems" },
      },
      text: "Finish or clear “Rows”.",
    },
    {
      // Names what to fix first.
      name: "a copy refused for an unfinished text, in German",
      locale: "de",
      session: {
        failedAction: "copy",
        unreachable: false,
        refused: { kind: "problems" },
      },
      text: "Behebe zuerst diese Punkte, dann speichere die Kopie:",
    },
    {
      name: "a failed Load theirs",
      session: {
        failedAction: "reload",
        unreachable: false,
        refused: { kind: "server", message: "Not found." },
      },
      text: "The saved version could not be loaded: Not found.",
    },
  ] as const;
  const conflictTitle = {
    en: "Someone else saved this dashboard",
    de: "Jemand anderes hat dieses Dashboard gespeichert",
  };
  for (const entry of cases)
    it(entry.name, async () => {
      const unfinished = unfinishedTexts();
      unfinished.set({
        key: "field:w1:limit",
        widgetId: "w1",
        slideId: "s1",
        tab: "style",
        fieldId: "w1-limit",
        text: "1.",
        label: "Rows",
      });
      const studio = {
        catalogs: { storeUpdate: null },
        unfinished,
        dispatch: () => {},
        setInspectorTab: () => {},
        sheet: "peek",
        setSheet: () => {},
      } as unknown as StudioContextValue;
      const model = {
        session: {
          conflict: true,
          saving: false,
          waiting: false,
          attempt: 0,
          loadTheirs: () => {},
          saveAsCopy: () => {},
          save: () => {},
          ...entry.session,
        },
        problems: [],
        state: {
          draft: { slides: [{ widgets: [{ id: "w1", type: "rows" }] }] },
        },
        catalog: { error: null },
        tableCatalog: { error: null },
      } as unknown as StudioContextValue;
      const { unmount } = await mountI18n(
        <StudioProvider value={{ ...studio, ...model }}>
          <Probe />
        </StudioProvider>,
        "locale" in entry ? entry.locale : "en",
      );
      try {
        const alert = document.querySelector('[role="alert"]')!;
        expect(alert.textContent).toContain(
          conflictTitle["locale" in entry ? entry.locale : "en"],
        );
        expect(alert.textContent).toContain(entry.text);
        // Its buttons are usable again.
        for (const button of alert.querySelectorAll("button"))
          expect(button.hasAttribute("aria-disabled")).toBe(false);
      } finally {
        await unmount();
      }
    });
});

describe("the banner's own controls (#1455)", () => {
  function Probe() {
    return (
      <>
        <h1 tabIndex={-1} id="studio-heading">
          Overview
        </h1>
        {useStudioBanner(problemsList)}
      </>
    );
  }
  afterEach(() => vi.unstubAllGlobals());

  /** The banner on contexts made for the case; returns the session. */
  async function mountBanner({
    session,
    listsFailed = false,
  }: {
    session: Record<string, unknown>;
    listsFailed?: boolean;
  }) {
    const heading = { current: null as HTMLElement | null };
    const calls = { save: vi.fn(), dismissRefusal: vi.fn() };
    const studio = {
      catalogs: { storeUpdate: null },
      unfinished: unfinishedTexts(),
      dispatch: () => {},
      setInspectorTab: () => {},
      sheet: "peek",
      setSheet: () => {},
    } as unknown as StudioContextValue;
    const model = {
      session: {
        conflict: false,
        refused: null,
        unreachable: false,
        failedAction: "save",
        saving: false,
        waiting: false,
        attempt: 0,
        ...calls,
        ...session,
      },
      dirty: true,
      heading,
      problems: [],
      state: { draft: { slides: [] } },
      catalog: { status: listsFailed ? "failed" : "ready", retry: () => {} },
      tableCatalog: { status: "ready", retry: () => {} },
    } as unknown as StudioContextValue;
    const mounted = await mountI18n(
      <StudioProvider value={{ ...studio, ...model }}>
        <Probe />
      </StudioProvider>,
    );
    heading.current = document.getElementById("studio-heading");
    view = mounted;
    return calls;
  }

  it("the unreachable banner's Try again is disabled offline with Save's reason, not a press that does nothing", async () => {
    vi.stubGlobal("navigator", { ...navigator, onLine: false });
    const { save } = await mountBanner({ session: { unreachable: true } });
    const alert = document.querySelector('[role="alert"]')!;
    expect(alert.textContent).toContain("netrics cannot be reached");
    const retry = [...alert.querySelectorAll("button")].find(
      (button) => button.textContent === "Try again",
    )!;
    expect(retry.getAttribute("aria-disabled")).toBe("true");
    const described = (retry.getAttribute("aria-describedby") ?? "")
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join("");
    expect(described).toBe(
      "You are offline. Your changes stay here until you save.",
    );
    await act(async () => retry.click());
    expect(save).not.toHaveBeenCalled();
  });

  it("online, Try again saves", async () => {
    vi.stubGlobal("navigator", { ...navigator, onLine: true });
    const { save } = await mountBanner({ session: { unreachable: true } });
    const retry = [
      ...document.querySelectorAll<HTMLButtonElement>('[role="alert"] button'),
    ].find((button) => button.textContent === "Try again")!;
    expect(retry.hasAttribute("aria-disabled")).toBe(false);
    await act(async () => retry.click());
    expect(save).toHaveBeenCalledOnce();
  });

  it("a server refusal can be dismissed: the focus goes to the heading", async () => {
    const { dismissRefusal } = await mountBanner({
      session: {
        refused: { kind: "server", message: "Your role cannot do this." },
      },
      listsFailed: true,
    });
    const alert = document.querySelector('[role="alert"]')!;
    expect(alert.textContent).toContain("Not saved");
    expect(alert.textContent).toContain("Your role cannot do this.");
    // The lists banner waits behind it.
    expect(document.body.textContent).not.toContain(
      "Some data could not be listed",
    );
    const dismiss = alert.querySelector<HTMLButtonElement>(
      'button[aria-label="Dismiss"]',
    )!;
    await act(async () => dismiss.click());
    expect(dismissRefusal).toHaveBeenCalledOnce();
    expect(document.activeElement?.id).toBe("studio-heading");
  });
});

describe("dismissing a server refusal (#1455)", () => {
  it("clears the server's word until the next save", async () => {
    const hook = await renderHook(useEditor, undefined);
    view = hook;
    await hook.run(() =>
      hook.current().dispatch({ type: "rename", name: "Sales" }),
    );
    api.saveDashboard.mockRejectedValue(
      new ApiError(400, "items_dimension_unknown"),
    );
    await hook.run(() => hook.current().session.save());
    expect(hook.current().session.refused?.kind).toBe("server");
    await hook.run(() => hook.current().session.dismissRefusal());
    expect(hook.current().session.refused).toBeNull();
  });
});
