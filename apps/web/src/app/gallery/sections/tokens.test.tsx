import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { webTranslator, type WebNamespace } from "@/lib/i18n/catalogs";

import { TokensSection } from "./tokens";

vi.mock("@/lib/i18n/server", () => ({
  getT: async (namespace: WebNamespace) => webTranslator("en", namespace),
}));

describe("the gallery's tokens section", () => {
  it("writes no values (tokens.css is the one place for them), each name on one line", async () => {
    const html = renderToStaticMarkup(await TokensSection());
    const text = html.replace(/<[^>]*>/g, " ");
    // No px, rem or colour values: the swatches and samples show them.
    expect(text).not.toMatch(/\d\s*(px|rem)\b|#[0-9a-f]{3,8}\b|rgb\(/i);
    const names = [...html.matchAll(/<code class="([^"]*)"/g)].map((match) =>
      match[1]!.split(/\s+/),
    );
    expect(names.length).toBeGreaterThan(20);
    for (const classes of names)
      expect(
        classes.includes("truncate") || classes.includes("whitespace-nowrap"),
        classes.join(" "),
      ).toBe(true);
  });
});
