// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  StoreTemplateOptions,
  StoreTemplatePlan,
  StoreTemplateScope,
} from "@netrics/contracts";

import { ApiError } from "@/lib/api";
import { mountI18n } from "@/lib/i18n/test-render";
import { click } from "@/test/interact";
import {
  accessibleDescription,
  allByRole,
  byRole,
  hasText,
  queryByRole,
} from "@/test/roles";

import { AppsTab } from "./apps-tab";
import { useInstallScope, type InstallScope } from "./use-install-scope";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh: () => {}, replace: () => {} }),
}));
const getStoreTemplateScopePlan = vi.fn();
const changeStoreTemplateScope = vi.fn();
const listConnectionResources = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  getStoreTemplateScopePlan: (...args: unknown[]) =>
    getStoreTemplateScopePlan(...args) as unknown,
  changeStoreTemplateScope: (...args: unknown[]) =>
    changeStoreTemplateScope(...args) as unknown,
  listConnectionResources: (...args: unknown[]) =>
    listConnectionResources(...args) as unknown,
}));

const W = "00000000-0000-4000-8000-000000000001";
const REQUEST = "00000000-0000-4000-8000-0000000000f1";
const APPLE = "00000000-0000-4000-8000-0000000000a1";
const PLAY = "00000000-0000-4000-8000-0000000000a2";
const OTHER = "00000000-0000-4000-8000-0000000000a3";
const options: StoreTemplateOptions = {
  connections: [
    {
      id: APPLE,
      name: "Apple team",
      connectorId: "app-store-connect",
      setupPending: false,
      apps: [{ id: "123", name: "Focus" }],
    },
    {
      id: PLAY,
      name: "Play account",
      connectorId: "google-play",
      setupPending: false,
      apps: [{ id: "com.focus", name: "Focus" }],
    },
    {
      id: OTHER,
      name: "Second Play",
      connectorId: "google-play",
      setupPending: false,
      apps: [],
    },
  ],
};
const portfolio: StoreTemplateScope = {
  requestId: REQUEST,
  connections: [APPLE, PLAY],
  appScope: null,
};

const plan: StoreTemplatePlan = {
  requestId: REQUEST,
  fromVersion: 1,
  toVersion: 1,
  basis: "a".repeat(64),
  summary: {
    measures: { added: 0, changed: 0, removed: 0 },
    steps: { added: 0, changed: 0, removed: 0 },
    widgets: { added: 0, changed: 0, removed: 0 },
    conflicts: 0,
    removals: 2,
  },
  records: [
    {
      key: `preparation:source:${PLAY}:downloads`,
      kind: "preparation",
      recordId: "00000000-0000-4000-8000-0000000000c1",
      name: "Downloads · Play account",
      hasUnpublishedDraft: false,
      items: [
        {
          ref: `preparation:source:${PLAY}:downloads#step:raw`,
          change: "removed",
          outcome: "propose_removal",
          original: { type: "source" },
          current: { type: "source" },
        },
        {
          ref: `preparation:source:${PLAY}:downloads#step:calculate_app_key`,
          change: "removed",
          outcome: "propose_removal",
          original: { type: "calculate", name: "App" },
          current: { type: "calculate", name: "Mine" },
        },
      ],
    },
    {
      key: "model:downloads",
      kind: "model",
      recordId: "00000000-0000-4000-8000-0000000000c2",
      name: "My apps · Downloads",
      hasUnpublishedDraft: false,
      items: [
        {
          ref: "model:downloads#settings:datasets",
          change: "changed",
          outcome: "scope",
          original: ["ref:a"],
          current: ["ref:a"],
          next: ["ref:b"],
        },
      ],
    },
  ],
};
/** A second removed source: two preparations to detach. */
const twoRemoved: StoreTemplatePlan = {
  ...plan,
  records: [
    ...plan.records,
    {
      key: `preparation:source:${PLAY}:ratings`,
      kind: "preparation",
      recordId: "00000000-0000-4000-8000-0000000000c3",
      name: "Ratings · Play account",
      hasUnpublishedDraft: false,
      items: [
        {
          ref: `preparation:source:${PLAY}:ratings#step:raw`,
          change: "removed",
          outcome: "propose_removal",
          original: { type: "source" },
          current: { type: "source" },
        },
      ],
    },
  ],
};
const applied = { id: "u1" };

let hook: InstallScope;
function Probe(props: Parameters<typeof useInstallScope>[0]) {
  hook = useInstallScope(props);
  return null;
}
const mounted: { unmount(): Promise<void> }[] = [];
async function mountHook(scope: StoreTemplateScope = portfolio) {
  mounted.push(
    await mountI18n(
      createElement(Probe, {
        workspaceId: W,
        requestId: REQUEST,
        scope,
        options,
      }),
    ),
  );
}
async function mountTab(
  props: Partial<Parameters<typeof AppsTab>[0]> = {},
  locale: "en" | "de" = "en",
) {
  mounted.push(
    await mountI18n(
      createElement(AppsTab, {
        workspaceId: W,
        requestId: REQUEST,
        scope: portfolio,
        options,
        locked: null,
        note: null,
        canFixSources: true,
        ...props,
      }),
      locale,
    ),
  );
}
const run = (action: () => unknown) =>
  act(async () => {
    await action();
  });
/** To the review of a plan, through the tab's own buttons. */
async function toReview(value: StoreTemplatePlan) {
  getStoreTemplateScopePlan.mockResolvedValue(value);
  await click(byRole("checkbox", /^Play account/));
  await click(byRole("button", "Review changes"));
}

beforeEach(() => {
  push.mockReset();
  getStoreTemplateScopePlan.mockReset();
  changeStoreTemplateScope.mockReset();
  listConnectionResources.mockReset();
});
afterEach(async () => {
  while (mounted.length) await mounted.pop()!.unmount();
});

describe("useInstallScope: the install's choices", () => {
  it("opens an install with its sources and app, clean", async () => {
    await mountHook({
      requestId: REQUEST,
      connections: [APPLE, PLAY],
      appScope: { connectionId: PLAY, appId: "com.focus" },
    });
    expect(hook.selected).toEqual([APPLE, PLAY]);
    expect(hook.mode).toBe("app");
    expect(hook.scope).toBe(`${PLAY}:com.focus`);
    expect(hook.scopeApp?.name).toBe("Focus");
    expect(hook.dirty).toBe(false);
    expect(hook.step).toBe("edit");
  });

  it("keeps the install's app choosable before its name is known", async () => {
    await mountHook({
      requestId: REQUEST,
      connections: [OTHER],
      appScope: { connectionId: OTHER, appId: "com.unknown" },
    });
    expect(hook.apps.map((app) => [app.key, app.name])).toEqual([
      [`${OTHER}:com.unknown`, "com.unknown"],
    ]);
    expect(hook.scopeApp?.account).toBe("Second Play");
  });

  it("is unsaved while the sources or the app differ from the install's", async () => {
    await mountHook();
    await run(() => hook.toggleSource(OTHER, true));
    expect(hook.dirty).toBe(true);
    await run(() => hook.toggleSource(OTHER, false));
    expect(hook.dirty).toBe(false);
    await run(() => hook.setMode("app"));
    expect(hook.dirty).toBe(true);
    await run(() => hook.setMode("portfolio"));
    expect(hook.dirty).toBe(false);
    // Unticking a source drops the app of it.
    await run(() => hook.setMode("app"));
    await run(() => hook.setScope(`${PLAY}:com.focus`));
    await run(() => hook.toggleSource(PLAY, false));
    expect(hook.scope).toBe("");
  });

  it("reads no plan without a source or without the app it shows", async () => {
    await mountHook();
    await run(() => hook.toggleSource(APPLE, false));
    await run(() => hook.toggleSource(PLAY, false));
    let read = true;
    await run(async () => {
      read = await hook.review();
    });
    expect(read).toBe(false);
    expect(hook.problem).toBe("Choose at least one source.");
    await run(() => hook.toggleSource(APPLE, true));
    await run(() => hook.setMode("app"));
    await run(async () => {
      read = await hook.review();
    });
    expect(read).toBe(false);
    expect(hook.problem).toBe("Choose the app the dashboard shows.");
    expect(getStoreTemplateScopePlan).not.toHaveBeenCalled();
  });

  it("refreshes a source's apps, keeping the known ones when one fails", async () => {
    await mountHook();
    listConnectionResources.mockImplementation((_w: string, id: string) =>
      id === APPLE
        ? Promise.resolve({ resources: [{ id: "124", name: "Notes" }] })
        : Promise.reject(new ApiError(503, "x")),
    );
    await run(() => hook.refreshApps());
    expect(hook.apps.map((app) => app.name)).toEqual([
      "Focus",
      "Notes",
      "Focus",
    ]);
    expect(hook.refreshFailed).toBe(true);
  });
});

describe("useInstallScope: review and apply", () => {
  it("reviews the chosen scope, applies it once with the decisions and turns clean", async () => {
    await mountHook();
    await run(() => hook.toggleSource(PLAY, false));
    getStoreTemplateScopePlan.mockResolvedValue(plan);
    await run(() => hook.review());
    expect(getStoreTemplateScopePlan).toHaveBeenCalledWith(W, REQUEST, {
      connections: [APPLE],
      appScope: null,
    });
    expect(hook.step).toBe("review");
    for (const item of plan.records[0]!.items)
      await run(() => hook.decide(item.ref, "remove"));
    let release!: (value: unknown) => void;
    changeStoreTemplateScope.mockReturnValue(
      new Promise((resolve) => (release = resolve)),
    );
    let first!: Promise<boolean>, second!: Promise<boolean>;
    await run(() => {
      first = hook.save();
      second = hook.save();
    });
    expect(changeStoreTemplateScope).toHaveBeenCalledOnce();
    expect(hook.saving).toBe(true);
    release(applied);
    expect(await first).toBe(true);
    expect(await second).toBe(true);
    const [, , body] = changeStoreTemplateScope.mock.calls[0]! as [
      string,
      string,
      { connections: string[]; basis: string; decisions: unknown[] },
    ];
    expect(body.connections).toEqual([APPLE]);
    expect(body.basis).toBe(plan.basis);
    expect(body.decisions).toHaveLength(2);
    await run(() => {});
    expect(hook.dirty).toBe(false);
  });

  it("reads a plan changed meanwhile again and asks again, nothing applied", async () => {
    await mountHook();
    await run(() => hook.toggleSource(PLAY, false));
    getStoreTemplateScopePlan.mockResolvedValue(plan);
    await run(() => hook.review());
    changeStoreTemplateScope.mockRejectedValue(
      new ApiError(409, "store_update_stale"),
    );
    getStoreTemplateScopePlan.mockResolvedValue(twoRemoved);
    let result!: boolean;
    await run(async () => {
      result = await hook.save();
    });
    expect(result).toBe(false);
    expect(hook.reloaded).toBe(true);
    expect(hook.plan).toBe(twoRemoved);
    expect(hook.dirty).toBe(true);
  });

  it("keeps every choice when applying fails, and says why", async () => {
    await mountHook();
    await run(() => hook.toggleSource(OTHER, true));
    getStoreTemplateScopePlan.mockResolvedValue({ ...plan, records: [] });
    await run(() => hook.review());
    changeStoreTemplateScope.mockRejectedValue(
      new ApiError(409, "store_update_open"),
    );
    await run(() => hook.save());
    expect(hook.error).toBeTruthy();
    expect(hook.selected).toEqual([APPLE, PLAY, OTHER]);
    expect(hook.dirty).toBe(true);
  });
});

describe("the Apps tab", () => {
  it("shows the sources, what the dashboard shows and Review changes, disabled until something changes", async () => {
    await mountTab();
    const boxes = allByRole("checkbox");
    expect(boxes.map((box) => box.getAttribute("aria-checked"))).toEqual([
      "true",
      "true",
      "false",
    ]);
    // No name field and no product links here: those are other tabs'.
    expect(hasText("Dashboard name")).toBe(false);
    expect(hasText("Link the same product")).toBe(false);
    const review = byRole("button", "Review changes");
    expect(review.getAttribute("aria-disabled")).toBe("true");
    expect(accessibleDescription(review)).toContain(
      "Change a source or the app first.",
    );
    await click(byRole("checkbox", /^Second Play/));
    expect(
      byRole("button", "Review changes").getAttribute("aria-disabled"),
    ).toBeNull();
  });

  it("keeps every choice as it is while an update comes first", async () => {
    await mountTab({ locked: "Review the update first." });
    for (const box of allByRole("checkbox"))
      expect(box.getAttribute("aria-disabled")).toBe("true");
    expect(accessibleDescription(byRole("button", "Review changes"))).toContain(
      "Review the update first.",
    );
  });

  it("shows the scope plan before applying: one Detach per removed preparation", async () => {
    await mountTab();
    await toReview(plan);
    expect(byRole("heading", "What changes")).toBeTruthy();
    expect(hasText("Apple team")).toBe(true);
    expect(hasText("Every app of these sources")).toBe(true);
    const card = byRole("heading", "Downloads · Play account").closest(
      "section",
    )!;
    expect(hasText("it is never deleted", card)).toBe(true);
    // Remove and keep both detach: one acknowledgement for the record.
    expect(allByRole("radio")).toEqual([]);
    expect(
      allByRole("checkbox", "Detach (kept in Data & measures)", card),
    ).toHaveLength(1);
    expect(hasText("0 of 1 decided")).toBe(true);
    expect(hasText("1 part follows your app selection")).toBe(true);
    // No template version summary for a change of apps.
    expect(hasText("No changes to measures")).toBe(false);
  });

  it("enables Apply once every preparation is detached, and opens the update after it", async () => {
    await mountTab();
    await toReview(twoRemoved);
    const boxes = allByRole("checkbox", "Detach (kept in Data & measures)");
    expect(boxes).toHaveLength(2);
    const apply = byRole("button", "Apply as drafts");
    expect(apply.getAttribute("aria-disabled")).toBe("true");
    expect(accessibleDescription(apply)).toContain(
      "Decide on 2 more items first.",
    );
    const issues = byRole("group", "Before you continue");
    expect(
      allByRole("link", undefined, issues).map((link) => link.textContent),
    ).toEqual([
      "Confirm that Downloads · Play account is detached.",
      "Confirm that Ratings · Play account is detached.",
    ]);
    await click(boxes[0]!);
    expect(hasText("1 of 2 decided")).toBe(true);
    await click(boxes[1]!);
    expect(queryByRole("group", "Before you continue")).toBeNull();
    changeStoreTemplateScope.mockResolvedValue(applied);
    await click(byRole("button", "Apply as drafts"));
    expect(changeStoreTemplateScope).toHaveBeenCalledOnce();
    expect(push).toHaveBeenCalledWith(
      `/workspaces/${W}/dashboards/stores/updates/${REQUEST}`,
    );
  });

  it("says when the apps are the ones the dashboard already uses, and Edit goes back", async () => {
    await mountTab();
    await toReview({ ...plan, records: [] });
    expect(hasText("These are the apps the dashboard already uses")).toBe(true);
    expect(queryByRole("button", "Apply as drafts")).toBeNull();
    await click(byRole("button", "Change the choices"));
    expect(byRole("button", "Review changes")).toBeTruthy();
    expect(
      byRole("checkbox", /^Play account/).getAttribute("aria-checked"),
    ).toBe("false");
  });

  it("shows the scope plan in German", async () => {
    await mountTab({}, "de");
    getStoreTemplateScopePlan.mockResolvedValue(plan);
    await click(byRole("checkbox", /^Play account/));
    await click(byRole("button", "Änderungen prüfen"));
    expect(byRole("heading", "Was sich ändert")).toBeTruthy();
    expect(hasText("Alle Apps dieser Quellen")).toBe(true);
    expect(hasText("sie wird nie gelöscht")).toBe(true);
    expect(hasText("0 von 1 entschieden")).toBe(true);
    expect(byRole("button", "Als Entwürfe anwenden")).toBeTruthy();
  });
});

describe("the Apps tab: one Banner, reasons and leaving", () => {
  const banners = () =>
    allByRole("alert")
      .concat(allByRole("status"))
      .filter(
        (element) =>
          element.closest("[data-slot]")?.getAttribute("data-slot") ===
          "banner",
      );
  const info = { tone: "info" as const, title: "The app slides follow." };

  it("an apply that failed outranks the page's note, which stays as a line", async () => {
    await mountTab({ note: info });
    expect(
      document.querySelectorAll('[data-testid="install-note"]'),
    ).toHaveLength(1);
    await toReview(twoRemoved);
    for (const box of allByRole("checkbox", "Detach (kept in Data & measures)"))
      await click(box);
    changeStoreTemplateScope.mockRejectedValue(new ApiError(500, "x"));
    await click(byRole("button", "Apply as drafts"));
    // One Banner: the error. The note follows as one quiet line.
    expect(
      document.querySelectorAll('[data-testid="install-note"]'),
    ).toHaveLength(0);
    expect(
      document.querySelectorAll('[data-testid="install-note-line"]'),
    ).toHaveLength(1);
    expect(banners()).toHaveLength(1);
    expect(push).not.toHaveBeenCalled();
  });

  it("a plan changed meanwhile: one Banner, and a line names the decisions that no longer apply", async () => {
    await mountTab({ note: info });
    await toReview(plan);
    await click(allByRole("checkbox", "Detach (kept in Data & measures)")[0]!);
    changeStoreTemplateScope.mockRejectedValue(
      new ApiError(409, "store_update_stale"),
    );
    // The reload no longer holds the decided record.
    getStoreTemplateScopePlan.mockResolvedValue({
      ...twoRemoved,
      records: twoRemoved.records.slice(1),
    });
    await click(byRole("button", "Apply as drafts"));
    expect(banners()).toHaveLength(1);
    expect(
      byRole("status", /^The update changed since you opened it/),
    ).toBeTruthy();
    expect(
      hasText(
        "Your decision on Downloads · Play account no longer applies: decide it again.",
      ),
    ).toBe(true);
  });

  it("a source the install names that the workspace no longer lists can be reviewed away", async () => {
    const GONE = "00000000-0000-4000-8000-0000000000a9";
    await mountTab({
      scope: {
        requestId: REQUEST,
        connections: [APPLE, PLAY, GONE],
        appScope: null,
      },
    });
    expect(
      byRole("button", "Review changes").getAttribute("aria-disabled"),
    ).toBeNull();
    getStoreTemplateScopePlan.mockResolvedValue({ ...plan, records: [] });
    await click(byRole("button", "Review changes"));
    expect(getStoreTemplateScopePlan.mock.calls[0]![2]).toEqual({
      connections: [APPLE, PLAY],
      appScope: null,
    });
  });

  it("while the apps are held, each source says why", async () => {
    await mountTab({ locked: "Publish the update's drafts first." });
    expect(accessibleDescription(byRole("checkbox", /^Second Play/))).toContain(
      "Publish the update's drafts first.",
    );
  });

  it("an apply that answers after the tab was left does not navigate", async () => {
    await mountTab();
    await toReview({ ...plan, records: [plan.records[1]!] });
    let release!: (value: unknown) => void;
    changeStoreTemplateScope.mockReturnValue(
      new Promise((resolve) => (release = resolve)),
    );
    await click(byRole("button", "Apply as drafts"));
    await mounted.pop()!.unmount();
    await act(async () => {
      release(applied);
      await Promise.resolve();
    });
    expect(push).not.toHaveBeenCalled();
  });
});

describe("each tab's hook stands alone", () => {
  it("the scope hook does not know the identity hook (no import between the three)", () => {
    const hooks = [
      "use-install-scope.ts",
      "use-product-links.ts",
      "use-product-identity.ts",
    ];
    for (const file of hooks) {
      const source = readFileSync(join(__dirname, file), "utf8");
      const imports = [...source.matchAll(/from\s+"([^"]+)"/g)].map(
        (match) => match[1]!,
      );
      for (const other of hooks.filter((each) => each !== file))
        expect(
          imports.filter((path) => path.includes(other.replace(/\.ts$/, ""))),
          `${file} imports ${other}`,
        ).toEqual([]);
    }
  });
});
