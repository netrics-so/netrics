import { describe, expect, it, vi } from "vitest";

import type { Workspace, WorkspaceTheme } from "@netrics/contracts";
import { BUILTIN_THEMES, type Locale } from "@netrics/domain";

import { SettingsForm } from "./(page)/settings-form";
import { SettingsView } from "./(page)/settings-view";
import { ThemeEditor } from "./themes/[themeId]/theme-editor";
import { renderI18n } from "@/lib/i18n/test-render";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
}));

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const theme: WorkspaceTheme = {
  id: ID(4),
  name: "Copy of Paper",
  base: "paper",
  tokens: BUILTIN_THEMES.paper.tokens,
  version: 1,
  warnings: [],
  createdAt: "2026-10-01T00:00:00.000Z",
  updatedAt: "2026-10-01T00:00:00.000Z",
};

function editorHtml(locale: Locale) {
  return renderI18n(
    <ThemeEditor
      workspaceId={ID(9)}
      theme={theme}
      baseName={locale === "de" ? "Papier" : "Paper"}
      readOnlyReason={null}
      initialSplit={0.5}
    />,
    locale,
  );
}

describe("theme editor", () => {
  it("renders in English", () => {
    const html = editorHtml("en");
    expect(html).toContain("Theme name");
    expect(html).toContain("Based on Paper");
    expect(html).toContain("Text on surface");
    expect(html).toContain("Normal (1.0×)");
    expect(html).toContain("Save theme");
    expect(html).toContain("Canvas and widgets");
  });

  it("renders in German", () => {
    const html = editorHtml("de");
    expect(html).toContain("Name des Designs");
    expect(html).toContain("Basiert auf Papier");
    expect(html).toContain("Text auf Fläche");
    expect(html).toContain("Normal (1,0×)");
    expect(html).toContain("Kontrast");
    expect(html).toContain("Design speichern");
    expect(html).toContain("Hintergrund und Widgets");
    expect(html).toMatch(/\d+,\d\d:1/);
    expect(html).not.toContain("Save theme");
  });
});

const workspace: Workspace = {
  id: ID(9),
  name: "Acme",
  timeZone: "Europe/Berlin",
  displayCurrency: "EUR",
  screenLocale: null,
  createdAt: "2026-10-01T00:00:00.000Z",
};

/** The Settings page as an owner (the form) and as a viewer (the values). */
function settingsHtml(locale: Locale) {
  return renderI18n(
    <>
      <SettingsForm
        workspace={workspace}
        roleName={locale === "de" ? "Inhaber" : "Owner"}
        automaticLanguage="English"
        conversion={{
          enabled: true,
          currencies: ["EUR", "USD"],
          latestRateDate: null,
          source: { name: "ECB reference rate", url: "https://ecb.example/" },
        }}
        deletion={{ onlyWorkspace: false, userId: "u1" }}
      />
      <SettingsView
        workspace={workspace}
        roleName={locale === "de" ? "Betrachter" : "Viewer"}
        automaticLanguage="English"
        ratesEnabled
      />
    </>,
    locale,
  );
}

describe("the Settings page", () => {
  it("names its fields, cards, roles and the danger zone in English", () => {
    const html = settingsHtml("en");
    for (const text of [
      "Acme. Your role: Owner.",
      "Acme. Your role: Viewer.",
      "Save changes",
      "General",
      "Time zone",
      "Screens’ language",
      "Automatic (English)",
      "Amounts in several currencies",
      "Converted to EUR",
      "ECB reference rate</a> of that day",
      "Delete workspace",
      "Owners and admins change these settings.",
    ])
      expect(html).toContain(text);
  });

  it("names them in German", () => {
    const html = settingsHtml("de");
    for (const text of [
      "Acme. Deine Rolle: Inhaber.",
      "Acme. Deine Rolle: Betrachter.",
      "Änderungen speichern",
      "Allgemein",
      "Zeitzone",
      "Sprache der Bildschirme",
      "Automatisch (English)",
      "Beträge in mehreren Währungen",
      "Umgerechnet in EUR",
      "ECB reference rate</a> dieses Tages",
      "Workspace löschen",
      "Inhaber und Admins ändern diese Einstellungen.",
    ])
      expect(html).toContain(text);
    expect(html).not.toContain("Save changes");
  });
});
