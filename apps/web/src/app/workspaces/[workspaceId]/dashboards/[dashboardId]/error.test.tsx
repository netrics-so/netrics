// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { shellDe } from "@/messages/shell/de";
import { shellEn } from "@/messages/shell/en";

import DashboardError from "./error";

/*
 * TV mode's and the Studio's error boundary (stage 3's
 * `[dashboardId]/error.tsx`): a render error at a TV-mode address (a
 * wall) shows one line and nothing to press or follow; the Studio (an
 * editing tool) keeps its Retry and its way back (lib/screen-surface).
 */

const state = vi.hoisted(() => ({ pathname: "" as string | null }));
vi.mock("next/navigation", () => ({
  usePathname: () => state.pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

async function mount(path: string | null, locale: "en" | "de" = "en") {
  state.pathname = path;
  const reset = vi.fn();
  ({ unmount } = await mountI18n(<DashboardError reset={reset} />, locale));
  return {
    reset,
    links: document.querySelectorAll("a").length,
    buttons: [...document.querySelectorAll("button")],
    bare: document.querySelector('[data-testid="surface-error"]'),
    text: document.body.textContent,
  };
}

describe("[dashboardId]/error", () => {
  it("a render error at a TV-mode address: one line, no link, no button", async () => {
    for (const [locale, words] of [
      ["en", shellEn.shell.surfaceError],
      ["de", shellDe.shell.surfaceError],
    ] as const) {
      for (const path of [
        "/workspaces/w1/dashboards/d1/tv",
        "/workspaces/w1/dashboards/d1/tv/",
      ]) {
        const result = await mount(path, locale);
        expect(result.bare, path).not.toBe(null);
        expect(result.text).toBe(words.title);
        expect(result.links).toBe(0);
        expect(result.buttons).toHaveLength(0);
        expect(document.querySelectorAll('[role="alert"]')).toHaveLength(1);
        await unmount!();
        unmount = null;
      }
    }
  });

  it("an address that cannot be read is treated as a wall", async () => {
    for (const path of ["", null]) {
      const result = await mount(path);
      expect(result.bare).not.toBe(null);
      expect(result.links + result.buttons.length).toBe(0);
      await unmount!();
      unmount = null;
    }
  });

  it("the Studio keeps Retry and the way back, unchanged", async () => {
    const result = await mount("/workspaces/w1/dashboards/d1/studio");
    expect(result.bare).toBe(null);
    expect(result.links).toBe(1);
    expect(document.querySelector("a")?.getAttribute("href")).toBe("/");
    expect(result.buttons).toHaveLength(1);
    await act(async () => result.buttons[0]!.click());
    expect(result.reset).toHaveBeenCalledTimes(1);
  });

  it("a dashboard's own address keeps the existing page", async () => {
    const result = await mount("/workspaces/w1/dashboards/d1");
    expect(result.bare).toBe(null);
    expect(result.links).toBe(1);
    expect(result.buttons).toHaveLength(1);
  });
});
