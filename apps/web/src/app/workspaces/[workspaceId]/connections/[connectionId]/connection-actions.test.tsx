// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  CommandRegistryProvider,
  useRegisteredCommands,
  type Command,
} from "@/lib/commands/registry";
import { ApiError } from "@/lib/api";
import { mountI18n } from "@/lib/i18n/test-render";
import { click, settle, typeInto } from "@/test/interact";

import { sourcesDe } from "@/messages/sources/de";
import { sourcesEn } from "@/messages/sources/en";
import { webTranslator } from "@/lib/i18n/catalogs";
import { listNames } from "@/lib/apple-ads";

import {
  ConnectionActions,
  impactSentences,
  mergeImpact,
} from "./connection-actions";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh, replace: () => {} }),
}));
const remove = vi.fn();
const impact = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  deleteConnection: (...args: unknown[]) => remove(...args),
  connectionDatasetImpact: (...args: unknown[]) => impact(...args),
}));

let registered: readonly Command[] = [];
function Probe() {
  registered = useRegisteredCommands();
  return null;
}

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  push.mockReset();
  refresh.mockReset();
  remove.mockReset();
  impact.mockReset();
});

async function mount(canDelete = true, datasetKeys: string[] = []) {
  ({ unmount } = await mountI18n(
    <CommandRegistryProvider>
      <ConnectionActions
        workspaceId="w"
        connectionId="c"
        connectionName="Railway apps"
        oauthProvider={null}
        canDelete={canDelete}
        datasetKeys={datasetKeys}
      />
      <Probe />
    </CommandRegistryProvider>,
  ));
}

const button = (text: string) =>
  [...document.querySelectorAll("button")].find(
    (element) => element.textContent === text,
  );

const modal = () => document.querySelector('[data-slot="modal"]');

describe("ConnectionActions (the danger zone)", () => {
  it("deletes behind a type-to-confirm question naming the source, and leaves Sync now to the header", async () => {
    await mount();
    expect(button("Sync now")).toBeUndefined();
    expect(registered).toEqual([]);
    expect(document.querySelector("#danger-zone h2")?.textContent).toBe(
      "Danger zone",
    );
    await click(button("Delete connection…")!);
    await settle();
    expect(modal()?.textContent).toContain("Delete “Railway apps”?");
    const confirm = [...modal()!.querySelectorAll("button")].find(
      (element) => element.textContent === "Delete",
    )!;
    expect(confirm.disabled).toBe(true);
    await typeInto(
      modal()!.querySelector("input") as HTMLInputElement,
      "Railway apps",
    );
    expect(confirm.disabled).toBe(false);
    remove.mockResolvedValue({ revocation: null });
    await click(confirm);
    await settle();
    expect(remove).toHaveBeenCalledWith("w", "c");
    // A plain delete is told on the Connected list.
    expect(push).toHaveBeenCalledWith("/workspaces/w/sources?deleted=1");
    // The shell's bell and Data badge come from the layout: rendered
    // again with the Connected list, so a deleted failing source leaves
    // them.
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(push.mock.invocationCallOrder[0]).toBeLessThan(
      refresh.mock.invocationCallOrder[0]!,
    );
  });

  it("names the dashboards and screens that show its data", async () => {
    impact.mockResolvedValue({
      keys: ["deployments"],
      preparations: [],
      models: [],
      dashboards: [
        { id: "d1", name: "Ops board", widgets: [], viaFilter: false },
      ],
      screens: [{ id: "s1", name: "Lobby", dashboardId: "d1" }],
      hidden: 0,
    });
    await mount(true, ["deployments"]);
    await click(button("Delete connection…")!);
    await settle();
    expect(impact).toHaveBeenCalledWith("w", "c", ["deployments"]);
    expect(modal()?.textContent).toContain(
      "The dashboard “Ops board” shows its data.",
    );
    expect(modal()?.textContent).toContain("The screen “Lobby” shows it.");
  });

  it("a refused delete says why in the card, and stays", async () => {
    await mount();
    await click(button("Delete connection…")!);
    await settle();
    await typeInto(
      modal()!.querySelector("input") as HTMLInputElement,
      "Railway apps",
    );
    remove.mockRejectedValue(new Error("boom"));
    await click(
      [...modal()!.querySelectorAll("button")].find(
        (element) => element.textContent === "Delete",
      )!,
    );
    await settle();
    expect(push).not.toHaveBeenCalled();
    expect(
      document.querySelector('#danger-zone [role="alert"]')?.textContent,
    ).toContain("Not removed");
  });

  it("stays busy while the Connected list opens, and long past 5 s", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    // The navigation does not end (a slow network).
    push.mockImplementation(() => new Promise(() => {}));
    try {
      await mount();
      await click(button("Delete connection…")!);
      await settle();
      await typeInto(
        modal()!.querySelector("input") as HTMLInputElement,
        "Railway apps",
      );
      remove.mockResolvedValue({ revocation: null });
      await click(
        [...modal()!.querySelectorAll("button")].find(
          (element) => element.textContent === "Delete",
        )!,
      );
      await settle();
      expect(push).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(20_000);
      await settle();
      expect(button("Delete connection…")!.getAttribute("aria-busy")).toBe(
        "true",
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("a connection already gone (a second click) lands on the Connected list with the result", async () => {
    await mount();
    await click(button("Delete connection…")!);
    await settle();
    await typeInto(
      modal()!.querySelector("input") as HTMLInputElement,
      "Railway apps",
    );
    remove.mockRejectedValue(new ApiError(404, "connection_not_found"));
    await click(
      [...modal()!.querySelectorAll("button")].find(
        (element) => element.textContent === "Delete",
      )!,
    );
    await settle();
    expect(push).toHaveBeenCalledWith("/workspaces/w/sources?deleted=1");
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(document.querySelector('#danger-zone [role="alert"]')).toBeNull();
  });

  it("is nothing for a role that may not delete", async () => {
    await mount(false);
    expect(document.querySelectorAll("button")).toHaveLength(0);
  });
});

const NONE = { preparations: 0, models: 0, dashboards: 0, screens: 0 };
function impactOf(parts: {
  preparations?: string[];
  models?: string[];
  dashboards?: string[];
  screens?: string[];
  hidden?: Partial<typeof NONE>;
}) {
  const named = (names: string[] = []) =>
    names.map((name, i) => ({ id: `${name}-${i}`, name }));
  return {
    keys: ["deployments"],
    preparations: named(parts.preparations),
    models: named(parts.models).map((model) => ({
      ...model,
      publishedVersion: 1,
      pinnedVersion: null,
    })),
    dashboards: named(parts.dashboards).map((dashboard) => ({
      ...dashboard,
      widgets: [],
      viaFilter: false,
    })),
    screens: named(parts.screens).map((screen) => ({
      ...screen,
      dashboardId: "d",
    })),
    hidden: { ...NONE, ...parts.hidden },
  };
}

describe.each(["en", "de"] as const)("impactSentences (%s)", (locale) => {
  const t = webTranslator(locale, "sources.connectionPage.settings");
  const say = (impact: ReturnType<typeof mergeImpact> | null) =>
    impactSentences(impact, t, (names) => listNames(names, locale));
  const text = (locale === "de" ? sourcesDe : sourcesEn).sources.connectionPage
    .settings as typeof sourcesEn.sources.connectionPage.settings;

  it("says nothing when nothing reads it, or when the impact is unknown", () => {
    expect(say(mergeImpact([impactOf({})]))).toEqual([]);
    expect(say(null)).toEqual([]);
  });

  it("names every kind the API reports, in the order data flows", () => {
    const lines = say(
      mergeImpact([
        impactOf({
          preparations: ["Clean deploys"],
          models: ["Ops model", "Cost model"],
          dashboards: ["Ops board"],
          screens: ["Lobby"],
        }),
      ]),
    );
    expect(lines).toHaveLength(4);
    expect(lines[0]).toContain("Clean deploys");
    expect(lines[1]).toContain("Ops model");
    expect(lines[1]).toContain("Cost model");
    expect(lines[2]).toContain("Ops board");
    expect(lines[3]).toContain("Lobby");
  });

  it("only hidden items: says how many the person cannot see", () => {
    const lines = say(
      mergeImpact([impactOf({ hidden: { models: 1, dashboards: 2 } })]),
    );
    expect(lines).toEqual([t("impactHidden", { count: 3 })]);
    expect(text.impactHidden).toContain("{count");
  });

  it("one hidden item is singular", () => {
    expect(say(mergeImpact([impactOf({ hidden: { screens: 1 } })]))[0]).toBe(
      t("impactHidden", { count: 1 }),
    );
  });

  it("merges batches: names once by id, hidden counts summed", () => {
    const merged = mergeImpact([
      impactOf({ models: ["Ops model"], hidden: { dashboards: 1 } }),
      impactOf({ models: ["Ops model"], hidden: { preparations: 2 } }),
    ]);
    expect(merged!.models).toHaveLength(1);
    expect(merged!.hidden).toBe(3);
    // Over two batches an item may be counted twice: "up to".
    expect(say(merged)).toContain(t("impactHiddenUpTo", { count: 3 }));
    expect(say(merged)).not.toContain(t("impactHidden", { count: 3 }));
  });
});
