import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { StatusChip } from "./status-chip";

describe("StatusChip", () => {
  it("renders its tone as data-tone, with its text", () => {
    for (const tone of ["ok", "warning", "error", "neutral"] as const) {
      const html = renderToStaticMarkup(
        <StatusChip tone={tone}>Healthy</StatusChip>,
      );
      expect(html).toContain(`data-tone="${tone}"`);
      expect(html).toContain("Healthy");
    }
  });

  it("colours each tone with its own token pair", () => {
    const html = (tone: "ok" | "warning" | "error" | "neutral") =>
      renderToStaticMarkup(<StatusChip tone={tone}>x</StatusChip>);
    expect(html("ok")).toContain("bg-ok-tint");
    expect(html("warning")).toContain("bg-warn-tint");
    expect(html("error")).toContain("bg-bad-tint");
    expect(html("neutral")).toContain("bg-fill");
  });

  it("keeps a long label on one line, cut with an ellipsis, the dot whole", () => {
    const html = renderToStaticMarkup(
      <StatusChip tone="warning">Waiting for the first import</StatusChip>,
    );
    expect(html).toMatch(
      /^<span[^>]*class="[^"]*\bmax-w-full\b[^"]*\bmin-w-0\b/,
    );
    expect(html).not.toMatch(/^<span[^>]*class="[^"]*(?<!:)\bshrink-0\b/);
    expect(html).toMatch(/before:shrink-0/);
    expect(html).toMatch(
      /<span class="min-w-0 overflow-hidden text-ellipsis [^"]*\[white-space:var\(--truncate-wrap,nowrap\)\]">Waiting for the first import<\/span>/,
    );
    expect(html).toMatch(
      /^<span[^>]*class="[^"]*\[white-space:var\(--truncate-wrap,nowrap\)\]/,
    );
  });

  it("wraps at a word, balanced, where its container lets it (a stacked table row, #1160)", () => {
    const html = renderToStaticMarkup(
      <StatusChip tone="error">Anmeldung fehlgeschlagen</StatusChip>,
    );
    expect(html).toMatch(/<span class="[^"]*\btext-balance\b/);
    // At a word: its least width (min-content) stays its longest word.
    expect(html).toMatch(/<span class="[^"]*\[overflow-wrap:break-word\]/);
    expect(html).not.toContain("overflow-wrap:anywhere");
  });

  it("busy: a spinning ring in place of the dot, the words kept", () => {
    const html = renderToStaticMarkup(
      <StatusChip tone="neutral" busy>
        Saving…
      </StatusChip>,
    );
    expect(html).toContain('data-busy="true"');
    expect(html).toContain('data-slot="spinner-mark"');
    expect(html).toContain("before:hidden");
    expect(html).toContain("Saving…");
    expect(
      renderToStaticMarkup(<StatusChip tone="neutral">Saved</StatusChip>),
    ).not.toContain("spinner-mark");
  });
});
