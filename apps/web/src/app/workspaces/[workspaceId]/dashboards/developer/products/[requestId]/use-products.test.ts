// @vitest-environment jsdom
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type {
  DataImpact,
  DeveloperProducts,
  StoreTemplateProducts,
} from "@netrics/contracts";

import { mountI18n } from "@/lib/i18n/test-render";
import type { UpdateFinish, UpdateRun } from "@/lib/template-update-run";
import { dashboardsEn } from "@/messages/dashboards/en";

import { PublishModal } from "./publish-modal";
import { webTranslator } from "@/lib/i18n/catalogs";
import { dashboardsDe } from "@/messages/dashboards/de";

import {
  changeNotice,
  needsDecision,
  outcomeOf,
  publishNotice,
  useProducts,
  type Products,
  type StatusRow,
} from "./use-products";

const api = vi.hoisted(() => ({
  changeDeveloperProducts: vi.fn(),
  getDeveloperProducts: vi.fn(),
  getStoreTemplateProducts: vi.fn(),
  linkStoreTemplateProducts: vi.fn(),
}));
const runs = vi.hoisted(() => ({
  prepare: vi.fn(),
  finish: vi.fn(),
}));
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  ...api,
}));
vi.mock("@/lib/template-update-run", async (original) => ({
  ...(await original<typeof import("@/lib/template-update-run")>()),
  prepareTemplateUpdate: runs.prepare,
  finishTemplateUpdate: runs.finish,
}));
vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
}));

const p = dashboardsEn.developerProducts;

/** The notices the hook raised, with their updates and dismissal. */
const notices: { updates: unknown[]; dismissed: boolean }[] = [];
vi.mock("@/lib/notify/notify-provider", async (original) => ({
  ...(await original<typeof import("@/lib/notify/notify-provider")>()),
  useNotify: () => () => {
    const notice = { updates: [] as unknown[], dismissed: false };
    notices.push(notice);
    return {
      update: (next: unknown) => notice.updates.push(next),
      dismiss: () => {
        notice.dismissed = true;
      },
    };
  },
}));
const W = "00000000-0000-4000-8000-000000000001";
const REQUEST = "00000000-0000-4000-8000-000000000002";
const STORES = "00000000-0000-4000-8000-000000000003";
const SHOP = "00000000-0000-4000-8000-0000000000b1";
const TABLE = "00000000-0000-4000-8000-0000000000c1";
const APPLE = "00000000-0000-4000-8000-0000000000a1";
const PLAY = "00000000-0000-4000-8000-0000000000a2";

export const read: DeveloperProducts = {
  requestId: REQUEST,
  name: "Developer portfolio",
  sources: [
    {
      connectionId: APPLE,
      name: "Apple team",
      connectorId: "app-store-connect",
      resources: [
        {
          id: "1001",
          name: "Shop",
          domains: [],
          projectId: SHOP,
          via: "link",
        },
      ],
    },
    {
      connectionId: PLAY,
      name: "Play account",
      connectorId: "google-play",
      resources: [
        {
          id: "com.shop",
          name: "Shop",
          domains: [],
          projectId: SHOP,
          via: "link",
        },
      ],
    },
  ],
  projects: [{ id: SHOP, name: "Shop", archived: false }],
  slides: { [SHOP]: "project-0000000000000000" },
  memberships: { [SHOP]: "b".repeat(64) },
  tables: { projects: TABLE, links: TABLE },
};

/** The App Portfolio holds both Shop apps as one product. */
const storeProducts = {
  requestId: STORES,
  products: [
    {
      productId: "product:shop",
      name: "Shop",
      apps: [
        {
          connectionId: APPLE,
          appId: "1001",
          name: "Shop",
          connectorId: "app-store-connect",
        },
        {
          connectionId: PLAY,
          appId: "com.shop",
          name: "Shop",
          connectorId: "google-play",
        },
      ],
    },
  ],
  tables: { products: TABLE, links: TABLE },
  slides: { "product:shop": "product-0000000000000000" },
  websites: [],
} as unknown as StoreTemplateProducts;

const impact = (dashboard: string, screen: string) =>
  ({
    target: { kind: "model", id: SHOP, name: dashboard },
    preparations: [],
    models: [],
    measures: [],
    dashboards: [
      {
        id: "00000000-0000-4000-8000-0000000000d1",
        name: dashboard,
        viaFilter: false,
        widgets: [],
      },
    ],
    screens: [{ id: "00000000-0000-4000-8000-0000000000e1", name: screen }],
    hidden: { preparations: 0, models: 0, dashboards: 0, screens: 0 },
  }) as unknown as DataImpact;

const ready = (dashboard: string, screen: string): UpdateRun =>
  ({
    kind: "ready",
    update: { id: dashboard, drafts: [], dashboards: [] },
    publish: { versions: [], impact: impact(dashboard, screen) },
  }) as unknown as UpdateRun;

/** A promise the test settles. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

let hook: Products;
let unmount: (() => Promise<void>) | null = null;

function Harness() {
  hook = useProducts({
    workspaceId: W,
    requestId: REQUEST,
    name: "Developer portfolio",
    initial: read,
    storeInstalls: [{ requestId: STORES, name: "App portfolio" }],
    canSwap: true,
  });
  return createElement(PublishModal, {
    open: hook.asking && (hook.outcome?.ready.length ?? 0) > 0,
    installs: hook.outcome?.ready ?? [],
    publishing: hook.saving,
    canSwap: true,
    onPublish: () => void hook.publish(),
    onOpenChange: (open: boolean) => {
      if (!open) hook.decline();
    },
  });
}

async function mount() {
  ({ unmount } = await mountI18n(createElement(Harness)));
}

/** Lets every queued promise and render run. */
const settle = () =>
  act(async () => {
    for (let at = 0; at < 5; at++)
      await new Promise((resolve) => setTimeout(resolve, 5));
  });

beforeEach(() => {
  notices.length = 0;
  api.changeDeveloperProducts.mockResolvedValue(read);
  api.getStoreTemplateProducts.mockResolvedValue(storeProducts);
  api.linkStoreTemplateProducts.mockResolvedValue(storeProducts);
  runs.finish.mockResolvedValue({ kind: "done", swapped: true });
});

afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  vi.clearAllMocks();
});

/** A rename of Shop: the Developer and the App Portfolio both update. */
async function renameShop() {
  await act(async () => {
    await hook.rename(SHOP, "Shop Pro");
  });
  await settle();
}

describe("useProducts", () => {
  it("two ready installs give one outcome with two entries, and PublishModal renders two impact lists and one publish button", async () => {
    runs.prepare
      .mockResolvedValueOnce(ready("Developer portfolio", "Office TV"))
      .mockResolvedValueOnce(ready("App portfolio", "Lobby TV"));
    await mount();
    await renameShop();

    expect(api.changeDeveloperProducts).toHaveBeenCalledWith(W, REQUEST, {
      tables: read.tables,
      rename: { projectId: SHOP, name: "Shop Pro", from: "Shop" },
    });
    expect(api.linkStoreTemplateProducts).toHaveBeenCalledTimes(1);
    expect(hook.outcome?.ready.map((entry) => entry.name)).toEqual([
      "Developer portfolio",
      "App portfolio",
    ]);
    expect(hook.outcome?.needsDecision).toEqual([]);
    expect(hook.asking).toBe(true);

    const dialog = document.querySelector('[role="dialog"]')!;
    expect(dialog.textContent).toContain(p.publish.title);
    expect(dialog.querySelectorAll('[data-slot="impact-list"]')).toHaveLength(
      2,
    );
    expect(dialog.textContent).toContain("Office TV");
    expect(dialog.textContent).toContain("Lobby TV");
    const publishButtons = [
      ...document.querySelectorAll<HTMLButtonElement>("button"),
    ].filter((button) => button.textContent === p.publish.confirm);
    expect(publishButtons).toHaveLength(1);
  });

  it("publish runs once for all of them", async () => {
    runs.prepare
      .mockResolvedValueOnce(ready("Developer portfolio", "Office TV"))
      .mockResolvedValueOnce(ready("App portfolio", "Lobby TV"));
    await mount();
    await renameShop();
    await act(async () => {
      // A double press: the second finds the first under way.
      void hook.publish();
      void hook.publish();
    });
    await settle();
    expect(runs.finish).toHaveBeenCalledTimes(2);
    expect(
      runs.finish.mock.calls.map(
        ([, run]) => (run as { update: { id: string } }).update.id,
      ),
    ).toEqual(["Developer portfolio", "App portfolio"]);
    expect(hook.outcome?.ready).toEqual([]);
    expect(hook.outcome?.needsDecision).toEqual([]);
    // Once more does nothing: nothing is ready any more.
    await act(async () => {
      await hook.publish();
    });
    expect(runs.finish).toHaveBeenCalledTimes(2);
  });

  it("each install's row settles as its own update does (#1282)", async () => {
    const first = deferred<UpdateFinish>();
    const second = deferred<UpdateFinish>();
    runs.prepare
      .mockResolvedValueOnce(ready("Developer portfolio", "Office TV"))
      .mockResolvedValueOnce(ready("App portfolio", "Lobby TV"));
    runs.finish
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    await mount();
    await renameShop();
    await act(async () => {
      void hook.publish();
    });
    await settle();
    const finishOf = (install: string) =>
      hook.rows.find((row) => row.install === install)?.finish;
    expect(finishOf("Developer portfolio")).toBe("publishing");
    expect(finishOf("App portfolio")).toBeNull();

    await act(async () => first.resolve({ kind: "done", swapped: true }));
    await settle();
    // The first row says it is on the screens while the second runs.
    expect(finishOf("Developer portfolio")).toEqual({
      kind: "done",
      swapped: true,
    });
    expect(finishOf("App portfolio")).toBe("publishing");
    expect(hook.saving).toBe(true);

    await act(async () => second.resolve({ kind: "done", swapped: true }));
    await settle();
    expect(finishOf("App portfolio")).toEqual({ kind: "done", swapped: true });
    expect(hook.saving).toBe(false);
  });

  it("a prepared update shows as preparing until its own answer comes", async () => {
    const developer = deferred<UpdateRun>();
    runs.prepare
      .mockReturnValueOnce(developer.promise)
      .mockResolvedValueOnce({ kind: "upToDate" });
    await mount();
    await act(async () => {
      await hook.rename(SHOP, "Shop Pro");
    });
    await settle();
    expect(hook.rows.map((row) => [row.install, row.update])).toEqual([
      ["Developer portfolio", "preparing"],
      ["App portfolio", "preparing"],
    ]);
    await act(async () => developer.resolve({ kind: "upToDate" }));
    await settle();
    expect(hook.rows.map((row) => row.update)).toEqual([
      { kind: "upToDate" },
      { kind: "upToDate" },
    ]);
    expect(hook.asking).toBe(false);
  });

  it("an apply refused with version_conflict is not tried again", async () => {
    runs.prepare
      .mockResolvedValueOnce({ kind: "review", reason: "version_conflict" })
      .mockResolvedValueOnce(ready("App portfolio", "Office TV"));
    await mount();
    await renameShop();
    // One plan and apply per install: the refusal stays on its row.
    expect(runs.prepare).toHaveBeenCalledTimes(2);
    expect(hook.rows.map((row) => row.update)).toEqual([
      { kind: "review", reason: "version_conflict" },
      expect.objectContaining({ kind: "ready" }),
    ]);
  });

  it("another person's change (store_update_stale) is not tried again", async () => {
    runs.prepare
      .mockResolvedValueOnce({ kind: "review", reason: "store_update_stale" })
      .mockResolvedValueOnce({ kind: "upToDate" });
    await mount();
    await renameShop();
    expect(runs.prepare).toHaveBeenCalledTimes(2);
    expect(hook.rows[0]!.update).toEqual({
      kind: "review",
      reason: "store_update_stale",
    });
  });

  it("Not now leaves the ready updates for a decision, each with its link", async () => {
    runs.prepare
      .mockResolvedValueOnce(ready("Developer portfolio", "Office TV"))
      .mockResolvedValueOnce({ kind: "review", reason: "decisions" });
    await mount();
    await renameShop();
    expect(hook.outcome?.needsDecision.map((entry) => entry.name)).toEqual([
      "App portfolio",
    ]);
    await act(async () => hook.decline());
    expect(hook.outcome?.needsDecision).toEqual([
      {
        requestId: REQUEST,
        name: "Developer portfolio",
        href: `/workspaces/${W}/dashboards/developer/updates/${REQUEST}`,
      },
      {
        requestId: STORES,
        name: "App portfolio",
        href: `/workspaces/${W}/dashboards/stores/updates/${STORES}`,
      },
    ]);
    expect(runs.finish).not.toHaveBeenCalled();
  });

  it("a refused write rejects and runs nothing after it", async () => {
    const { ApiError } = await import("@/lib/api");
    api.changeDeveloperProducts.mockRejectedValueOnce(
      new ApiError(409, "developer_links_stale", {}),
    );
    await mount();
    await expect(
      act(async () => {
        await hook.rename(SHOP, "Shop Pro");
      }),
    ).rejects.toMatchObject({ code: "developer_links_stale" });
    expect(api.getStoreTemplateProducts).not.toHaveBeenCalled();
    expect(runs.prepare).not.toHaveBeenCalled();
    expect(hook.saving).toBe(false);
    expect(hook.rows).toEqual([]);
    // Told once, by the flyout (its conflict choice): the progress notice
    // goes, no error notice says it again.
    expect(notices.at(-1)?.dismissed).toBe(true);
    expect(notices.flatMap((notice) => notice.updates)).toEqual([]);
  });

  it("once a change ran, its notice says what changeNotice says of the rows", async () => {
    runs.prepare.mockResolvedValue({ kind: "review", reason: "drafts" });
    await mount();
    await act(async () => {
      await hook.unlink(SHOP);
    });
    await settle();
    const last = notices.at(-1)!.updates.at(-1);
    // Both installs' updates wait for a review: the Banner's two.
    expect(last).toEqual({
      kind: "success",
      title: p.notice.unlinked.replace("{name}", "Shop"),
      detail: "2 dashboard updates need you.",
    });
  });

  it("a refused Unlink is told by the notice (it has no flyout)", async () => {
    const { ApiError } = await import("@/lib/api");
    api.changeDeveloperProducts.mockRejectedValueOnce(
      new ApiError(409, "developer_links_stale", {}),
    );
    // The products read again after the stale answer.
    api.getDeveloperProducts.mockResolvedValueOnce(read);
    await mount();
    let unlinked = true;
    await act(async () => {
      unlinked = await hook.unlink(SHOP);
    });
    expect(unlinked).toBe(false);
    expect(notices.at(-1)?.updates).toContainEqual({
      kind: "error",
      title: p.notice.stale,
    });
  });

  it("Save mine anyway builds the change on the products read again", async () => {
    runs.prepare.mockResolvedValue({ kind: "upToDate" });
    api.getDeveloperProducts.mockResolvedValueOnce({
      ...read,
      projects: [
        { id: SHOP, name: "Shop (renamed elsewhere)", archived: false },
      ],
      tables: { projects: SHOP, links: SHOP },
    });
    await mount();
    await act(async () => {
      await hook.rename(SHOP, "Shop Pro", { reread: true });
    });
    await settle();
    expect(api.changeDeveloperProducts).toHaveBeenCalledWith(W, REQUEST, {
      tables: { projects: SHOP, links: SHOP },
      rename: {
        projectId: SHOP,
        name: "Shop Pro",
        from: "Shop (renamed elsewhere)",
      },
    });
  });
});

describe("needsDecision and outcomeOf", () => {
  const row = (patch: Partial<StatusRow>): StatusRow => ({
    key: "k",
    install: "Developer portfolio",
    template: "developer",
    requestId: REQUEST,
    store: null,
    update: ready("Developer portfolio", "Office TV"),
    finish: null,
    ...patch,
  });

  it("asks for a decision on a review, a stopped publish, a copy not switched and a declined update", () => {
    expect(needsDecision(row({}), false)).toBe(false);
    expect(needsDecision(row({}), true)).toBe(true);
    expect(
      needsDecision(
        row({ update: { kind: "review", reason: "drafts" } }),
        false,
      ),
    ).toBe(true);
    expect(
      needsDecision(row({ finish: { kind: "review", reason: "x" } }), false),
    ).toBe(true);
    expect(
      needsDecision(row({ finish: { kind: "done", swapped: false } }), false),
    ).toBe(true);
    expect(
      needsDecision(row({ finish: { kind: "done", swapped: true } }), false),
    ).toBe(false);
    expect(needsDecision(row({ update: "preparing" }), true)).toBe(false);
    expect(needsDecision(row({ update: { kind: "upToDate" } }), true)).toBe(
      false,
    );
  });

  it("says nothing needs a decision while a change still runs", () => {
    const rows = [row({ update: { kind: "review", reason: "decisions" } })];
    expect(
      outcomeOf(W, rows, { asking: false, running: true })?.needsDecision,
    ).toEqual([]);
    expect(
      outcomeOf(W, rows, { asking: false, running: false })?.needsDecision,
    ).toHaveLength(1);
    expect(outcomeOf(W, [], { asking: false, running: false })).toBeNull();
  });
});

describe("the notices say only what is true (I1, M10)", () => {
  const en = webTranslator("en", "developerProducts");
  const de = webTranslator("de", "developerProducts");
  const row = (patch: Partial<StatusRow>): StatusRow => ({
    key: patch.install ?? "k",
    install: "Developer portfolio",
    template: "developer",
    requestId: REQUEST,
    store: null,
    update: { kind: "upToDate" },
    finish: null,
    ...patch,
  });
  const review = { kind: "review", reason: "drafts" } as const;

  it("all up to date: saved, and the dashboards were already up to date", () => {
    expect(changeNotice([row({})], p.notice.saved, en)).toEqual({
      kind: "success",
      title: "Saved.",
      detail: p.notice.upToDate,
    });
  });

  it("an update that needs you: saved, and how many need you, as the Banner counts them; never “updated”", () => {
    const notice = changeNotice(
      [
        row({ update: review }),
        row({
          install: "App portfolio",
          store: { kind: "failed", message: "x" },
          update: null,
        }),
      ],
      p.notice.saved,
      en,
    );
    // The count is the Banner's (reviews only); a failed App Portfolio
    // link is said in its own words.
    expect(notice.detail).toBe(
      "One dashboard update needs you. The apps of one App portfolio were not linked.",
    );
    expect(`${notice.title} ${notice.detail}`).not.toMatch(/updated\./);
    expect(
      changeNotice(
        [row({ update: review })],
        dashboardsDe.developerProducts.notice.saved,
        de,
      ).detail,
    ).toBe("Ein Update eines Dashboards braucht dich.");
  });

  it("drafted until published: saved, and how many are ready to publish", () => {
    expect(
      changeNotice(
        [row({ update: ready("Developer portfolio", "TV") })],
        p.notice.unlinked.replace("{name}", "Shop"),
        en,
      ),
    ).toEqual({
      kind: "success",
      title: "Shop is unlinked.",
      detail: "One updated dashboard is ready to publish.",
    });
  });

  it("publishing: all on screens, not switched, or stopped (an error, never silent)", () => {
    const done = (swapped: boolean) =>
      row({
        update: ready("Developer portfolio", "TV"),
        finish: { kind: "done", swapped },
      });
    expect(publishNotice([done(true)], en)).toEqual({
      kind: "success",
      title: p.notice.published,
    });
    expect(publishNotice([done(false)], en)).toEqual({
      kind: "success",
      title: p.notice.published,
      detail: "Put it on your screens from its update.",
    });
    expect(
      publishNotice(
        [
          done(true),
          row({
            update: ready("App portfolio", "TV"),
            finish: { kind: "review", reason: "x" },
          }),
        ],
        de,
      ),
    ).toEqual({
      kind: "error",
      title: "Ein Update eines Dashboards hat vor dem Ende angehalten.",
    });
  });
});
