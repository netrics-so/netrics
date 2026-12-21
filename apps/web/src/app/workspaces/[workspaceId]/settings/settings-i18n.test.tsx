import { describe, expect, it, vi } from "vitest";

import type { WorkspaceTheme } from "@netrics/contracts";
import { BUILTIN_THEMES, type Locale } from "@netrics/domain";

import { DisplayCurrencyForm } from "./display-currency-form";
import { RenameWorkspaceForm } from "./rename-workspace-form";
import { ThemeEditor } from "./themes/[themeId]/theme-editor";
import { renderI18n } from "@/lib/i18n/test-render";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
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

describe("workspace forms", () => {
  it("render in both languages", () => {
    const forms = (locale: Locale) =>
      renderI18n(
        <>
          <RenameWorkspaceForm workspaceId={ID(9)} currentName="Acme" />
          <DisplayCurrencyForm
            workspaceId={ID(9)}
            currentDisplayCurrency="EUR"
            options={{
              enabled: true,
              currencies: ["EUR", "USD"],
              latestRateDate: null,
              source: {
                name: "ECB reference rate",
                url: "https://ecb.example/",
              },
            }}
          />
        </>,
        locale,
      );
    const en = forms("en");
    expect(en).toContain("Workspace name");
    expect(en).toContain("Converted to EUR (≈)");
    const de = forms("de");
    expect(de).toContain("Name des Workspaces");
    expect(de).toContain("Umbenennen");
    expect(de).toContain("Pro Währung (exakt)");
    expect(de).toContain("Umgerechnet in USD (≈)");
    expect(de).toContain("ECB reference rate</a> dieses Tages");
  });
});
