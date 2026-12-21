// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { THEME_COOKIE } from "@/lib/preferences";

import { applyTheme, ThemeSetting } from "./theme-setting";

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  document.documentElement.dataset.theme = "system";
  document.cookie = `${THEME_COOKIE}=; Max-Age=0; Path=/`;
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

const radio = (name: string) =>
  Array.from(document.querySelectorAll<HTMLElement>('[role="radio"]')).find(
    (element) => element.textContent === name,
  )!;

describe("ThemeSetting", () => {
  it("shows the theme the page has", async () => {
    document.documentElement.dataset.theme = "dark";
    ({ unmount } = await mountI18n(<ThemeSetting />));
    expect(radio("Dark").getAttribute("aria-checked")).toBe("true");
    expect(radio("System").getAttribute("aria-checked")).toBe("false");
  });

  it("an unknown value on the page counts as system", async () => {
    document.documentElement.dataset.theme = "purple";
    ({ unmount } = await mountI18n(<ThemeSetting />, "de"));
    expect(radio("System").getAttribute("aria-checked")).toBe("true");
    expect(radio("Dunkel")).toBeDefined();
  });

  it("applies the choice at once and stores it for this browser", async () => {
    ({ unmount } = await mountI18n(<ThemeSetting />));
    await act(async () => radio("Light").click());
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(document.cookie).toContain(`${THEME_COOKIE}=light`);
    expect(radio("Light").getAttribute("aria-checked")).toBe("true");
  });

  it("follows a change made elsewhere on the page", async () => {
    ({ unmount } = await mountI18n(<ThemeSetting />));
    await act(async () => {
      applyTheme("dark");
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(radio("Dark").getAttribute("aria-checked")).toBe("true");
  });

  it("row: the three choices in one compact line with a visible label", async () => {
    ({ unmount } = await mountI18n(<ThemeSetting variant="row" />));
    const field = document.querySelector<HTMLElement>(
      '[data-slot="segmented-field"]',
    )!;
    // Beside the label, at their own width (not stretched as in the menu).
    expect(field.className).toContain("flex-row");
    expect(field.className).not.toContain("w-full");
    const group = document.querySelector('[role="radiogroup"]')!;
    const label = document.getElementById(
      group.getAttribute("aria-labelledby")!,
    )!;
    expect(label.textContent).toBe("Appearance");
    expect(label.className).not.toContain("sr-only");
    expect(document.querySelectorAll('[role="radio"]')).toHaveLength(3);
    await act(async () => radio("Dark").click());
    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("menu (the default) stretches the choices across the menu", async () => {
    ({ unmount } = await mountI18n(<ThemeSetting />));
    const field = document.querySelector<HTMLElement>(
      '[data-slot="segmented-field"]',
    )!;
    expect(field.className).toContain("w-full");
    expect(field.className).not.toContain("flex-row");
  });
});
