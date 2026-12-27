// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { shellDe } from "@/messages/shell/de";
import { shellEn } from "@/messages/shell/en";

import DashboardError from "./error";

/*
 * TV mode's error boundary (stage 3's `[dashboardId]/error.tsx`, moved
 * unchanged to `tv/` in stage 5): every address of the segment is a wall,
 * so a render error shows one line and nothing to press or follow
 * (lib/screen-surface's rule), whatever the address. The Studio has its own
 * (`studio/error.tsx`, its test there).
 */

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

async function mount(locale: "en" | "de") {
  ({ unmount } = await mountI18n(<DashboardError />, locale));
  return {
    links: document.querySelectorAll("a").length,
    buttons: document.querySelectorAll("button").length,
    alerts: document.querySelectorAll('[role="alert"]').length,
    bare: document.querySelector('[data-testid="surface-error"]'),
    text: document.body.textContent,
  };
}

describe("tv/error", () => {
  it("a render error: one line, no link, no button", async () => {
    const result = await mount("en");
    expect(result.bare).not.toBe(null);
    expect(result.text).toBe(shellEn.shell.surfaceError.title);
    expect(result.links).toBe(0);
    expect(result.buttons).toBe(0);
    expect(result.alerts).toBe(1);
  });

  it("says its line in German", async () => {
    const result = await mount("de");
    expect(shellDe.shell.surfaceError.title).not.toBe(
      shellEn.shell.surfaceError.title,
    );
    expect(result.text).toBe(shellDe.shell.surfaceError.title);
    expect(result.links + result.buttons).toBe(0);
  });
});
