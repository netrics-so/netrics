// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import type { Workspace } from "@netrics/contracts";

import { mountI18n } from "@/lib/i18n/test-render";
import { settingsDe } from "@/messages/settings/de";
import { settingsEn } from "@/messages/settings/en";
import { allByRole, byRole, hasText } from "@/test/roles";

import { SettingsView } from "./settings-view";

const workspace: Workspace = {
  id: "00000000-0000-4000-8000-000000000001",
  name: "Acme",
  timeZone: "Europe/Berlin",
  displayCurrency: "USD",
  screenLocale: null,
  createdAt: "2026-12-01T10:00:00.000Z",
};

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

/** The terms of the page's KeyValueLists, in order. */
const terms = () =>
  [...document.querySelectorAll("dt")].map((term) => term.textContent);

describe("SettingsView", () => {
  it("a viewer sees the four values and the line, no input and no Save", async () => {
    const t = settingsEn.workspaceSettings;
    ({ unmount } = await mountI18n(
      <SettingsView
        workspace={workspace}
        roleName="Viewer"
        automaticLanguage="English"
        ratesEnabled
      />,
    ));
    expect(byRole("heading", t.title).tagName).toBe("H1");
    expect(hasText("Acme. Your role: Viewer.")).toBe(true);
    expect(hasText(t.readOnly)).toBe(true);
    const text = document.body.textContent ?? "";
    for (const [term, value] of [
      [t.general.name, "Acme"],
      [t.general.timeZone, "Europe/Berlin"],
      [t.general.screenLanguage, "Automatic (English)"],
      [t.currency.label, "Converted to USD"],
    ])
      expect(text).toContain(`${term}${value}`);
    expect(terms()).toEqual([
      t.general.name,
      t.general.timeZone,
      t.general.screenLanguage,
      t.currency.label,
    ]);
    // Nothing to change and nothing that sends.
    expect(
      document.querySelectorAll("input, select, textarea, form"),
    ).toHaveLength(0);
    expect(allByRole("combobox")).toHaveLength(0);
    expect(allByRole("button")).toHaveLength(0);
    expect(hasText(t.save)).toBe(false);
    expect(hasText(t.deletion.title)).toBe(false);
  });

  it("names a chosen screens' language and exact amounts, in German", async () => {
    const t = settingsDe.workspaceSettings;
    ({ unmount } = await mountI18n(
      <SettingsView
        workspace={{ ...workspace, screenLocale: "de", displayCurrency: null }}
        roleName="Bearbeiter"
        automaticLanguage="English"
        ratesEnabled
      />,
      "de",
    ));
    expect(hasText("Acme. Deine Rolle: Bearbeiter.")).toBe(true);
    expect(hasText(t.readOnly)).toBe(true);
    const text = document.body.textContent ?? "";
    expect(text).toContain(`${t.general.screenLanguage}Deutsch`);
    expect(text).toContain(`${t.currency.label}${t.currency.perCurrency}`);
  });

  it("says amounts show per currency when the installation fetches no rates, whatever is stored", async () => {
    const t = settingsEn.workspaceSettings;
    ({ unmount } = await mountI18n(
      <SettingsView
        workspace={workspace}
        roleName="Viewer"
        automaticLanguage="English"
        ratesEnabled={false}
      />,
    ));
    const text = document.body.textContent ?? "";
    // The stored USD is not used: dashboards show amounts per currency.
    expect(text).toContain(`${t.currency.label}${t.currency.perCurrency}`);
    expect(text).toContain(t.currency.off);
    expect(text).not.toContain("Converted to USD");
  });

  it("when the rates could not be read: the stored choice, without the line about rates", async () => {
    const t = settingsEn.workspaceSettings;
    ({ unmount } = await mountI18n(
      <SettingsView
        workspace={workspace}
        roleName="Viewer"
        automaticLanguage="English"
        ratesEnabled={null}
      />,
    ));
    const text = document.body.textContent ?? "";
    expect(text).toContain("Converted to USD");
    expect(text).not.toContain(t.currency.off);
  });
});
