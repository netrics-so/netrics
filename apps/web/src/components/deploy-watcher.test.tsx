import { describe, expect, it } from "vitest";

import { webTranslator } from "@/lib/i18n/catalogs";

describe("deploy notice", () => {
  it("is worded in both languages", () => {
    expect(webTranslator("en", "deployNotice")("reloading")).toBe(
      "netrics was updated — reloading…",
    );
    expect(webTranslator("de", "deployNotice")("onNavigation")).toBe(
      "netrics wurde aktualisiert – die Seite lädt neu, sobald du weiternavigierst.",
    );
  });
});
