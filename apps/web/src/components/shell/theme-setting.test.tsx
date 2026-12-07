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
});
