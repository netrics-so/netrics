import { describe, expect, it, vi } from "vitest";

import type { Locale } from "@netrics/domain";

import { CreateWorkspaceForm } from "./create-workspace-form";
import { renderI18n } from "@/lib/i18n/test-render";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
}));

function form(locale: Locale) {
  return renderI18n(<CreateWorkspaceForm />, locale);
}

describe("create workspace form", () => {
  it("renders in English", () => {
    const html = form("en");
    for (const text of [
      "Workspace name",
      "Add demo data and a sample dashboard",
      "Create workspace",
    ]) {
      expect(html).toContain(text);
    }
  });

  it("renders in German", () => {
    const html = form("de");
    for (const text of [
      "Name des Workspaces",
      "Demodaten und ein Beispiel-Dashboard hinzufügen",
      "Workspace erstellen",
    ]) {
      expect(html).toContain(text);
    }
  });
});
