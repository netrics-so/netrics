// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ApiHealth } from "@/lib/api";
import { mountI18n } from "@/lib/i18n/test-render";
import { shellDe } from "@/messages/shell/de";
import { shellEn } from "@/messages/shell/en";

import StatusPage from "./page";

/*
 * The status page (spec "Status"): the Service card's three rows as
 * StatusChips for up, down and unknown; the one Banner only when the API
 * cannot be reached; the versions as today, for anyone.
 */

const state = vi.hoisted(() => ({
  locale: "en" as "en" | "de",
  health: null as ApiHealth | null,
  refresh: vi.fn(),
}));

vi.mock("@/lib/i18n/server", async () => {
  const { webTranslator } = await import("@/lib/i18n/catalogs");
  return {
    getT: async (namespace: Parameters<typeof webTranslator>[1]) =>
      webTranslator(state.locale, namespace),
  };
});
vi.mock("@/lib/api", () => ({ fetchApiHealth: async () => state.health }));
vi.mock("@/lib/build-info", () => ({
  buildInfo: () => ({ version: "0.3.2", commit: "a45ce24" }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: state.refresh, push: vi.fn() }),
  usePathname: () => "/status",
}));

const UP: ApiHealth = {
  live: { status: "ok", version: "0.3.2", commit: "b56df35" },
  ready: { status: "ready", database: "up" },
  error: null,
} as ApiHealth;
const NOT_READY: ApiHealth = {
  live: { status: "ok", version: "0.3.2", commit: "b56df35" },
  ready: { status: "not_ready", database: "down" },
  error: null,
} as ApiHealth;
const UNREACHABLE: ApiHealth = {
  live: null,
  ready: null,
  error: "fetch failed",
};

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  state.locale = "en";
  state.refresh.mockReset();
});

async function mount(health: ApiHealth, locale: "en" | "de" = "en") {
  state.health = health;
  state.locale = locale;
  ({ unmount } = await mountI18n(await StatusPage(), locale));
}

/** The rows of a KeyValueList: [term, value]. */
const rows = (testId: string) =>
  [
    ...document.querySelectorAll(
      `[data-testid="${testId}"] [data-slot="key-value-row"]`,
    ),
  ].map((row) => [
    row.querySelector("dt")?.textContent,
    row.querySelector("dd")?.textContent,
  ]);

const chips = shellEn.shell.status.chips;
const banners = () => document.querySelectorAll('[data-slot="banner"]');

describe("status page", () => {
  it("the three rows' chips when everything is up", async () => {
    await mount(UP);
    expect(rows("status-service")).toEqual([
      ["API", chips.live],
      ["Ready", chips.ready],
      ["Database", chips.up],
    ]);
    expect(banners()).toHaveLength(0);
  });

  it("the chips when the API answers but is not ready and the database is down", async () => {
    await mount(NOT_READY);
    expect(rows("status-service")).toEqual([
      ["API", chips.live],
      ["Ready", chips.notReady],
      ["Database", chips.down],
    ]);
    expect(banners()).toHaveLength(0);
  });

  it("unreachable: the chips unknown and one Banner with the reason", async () => {
    await mount(UNREACHABLE);
    expect(rows("status-service")).toEqual([
      ["API", chips.unreachable],
      ["Ready", chips.unknown],
      ["Database", chips.unknown],
    ]);
    expect(banners()).toHaveLength(1);
    expect(banners()[0]!.textContent).toContain(
      shellEn.shell.status.unreachableTitle,
    );
    expect(banners()[0]!.textContent).toContain("Reason: fetch failed");
    expect(rows("status-versions")).toEqual([
      ["Web", "0.3.2 (a45ce24)"],
      ["API", chips.unknown],
    ]);
  });

  it("the versions and commits, the commit in the mono face", async () => {
    await mount(UP);
    expect(rows("status-versions")).toEqual([
      ["Web", "0.3.2 (a45ce24)"],
      ["API", "0.3.2 (b56df35)"],
    ]);
    expect(
      [
        ...document.querySelectorAll('[data-testid="status-versions"] code'),
      ].map((code) => code.textContent),
    ).toEqual(["a45ce24", "b56df35"]);
  });

  it('one h1, "Checked at" and "Check again", which refreshes', async () => {
    await mount(UP);
    const h1 = [...document.querySelectorAll("h1")];
    expect(h1.map((h) => h.textContent)).toEqual(["Status"]);
    expect(
      document.querySelector('[data-testid="status-checked-at"]')?.textContent,
    ).toMatch(/^Checked at /);
    const check = [...document.querySelectorAll("button")].find(
      (button) => button.textContent === shellEn.shell.status.checkAgain,
    );
    check!.click();
    expect(state.refresh).toHaveBeenCalledTimes(1);
  });

  it("in German", async () => {
    await mount(UNREACHABLE, "de");
    const de = shellDe.shell.status;
    expect(rows("status-service")).toEqual([
      [de.api, de.chips.unreachable],
      [de.ready, de.chips.unknown],
      [de.database, de.chips.unknown],
    ]);
    expect(
      document.querySelector('[data-testid="status-checked-at"]')?.textContent,
    ).toMatch(/^Geprüft um /);
    expect(banners()[0]!.textContent).toContain("Grund: fetch failed");
  });
});
