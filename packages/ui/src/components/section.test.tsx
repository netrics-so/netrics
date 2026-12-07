import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Section } from "./section";

describe("Section", () => {
  it("is a region named by its title, a second-level heading", () => {
    const html = renderToStaticMarkup(
      <Section
        title="Sync history"
        description="The last 30 syncs, newest first."
        actions={<button type="button">Export</button>}
      >
        <p>Rows</p>
      </Section>,
    );
    const id = /<h2 id="([^"]+)"/.exec(html)?.[1];
    expect(id).toBeTruthy();
    expect(html).toMatch(
      new RegExp(`^<section data-slot="section" aria-labelledby="${id}"`),
    );
    expect(html).toContain(">Sync history</h2>");
    expect(html).toContain("The last 30 syncs, newest first.");
    expect(html).toContain(">Export</button>");
    expect(html).toContain("<p>Rows</p>");
    // One heading level only: sections never add an h1.
    expect(html).not.toContain("<h1");
  });

  it("without a title it is a plain group with no heading", () => {
    const html = renderToStaticMarkup(
      <Section>
        <p>Rows</p>
      </Section>,
    );
    expect(html).toMatch(/^<div data-slot="section"/);
    expect(html).not.toContain("<h2");
    expect(html).not.toContain("aria-labelledby");
  });

  it("wraps a long title instead of overflowing", () => {
    const html = renderToStaticMarkup(
      <Section title="Datenquellen">
        <p>Rows</p>
      </Section>,
    );
    expect(html).toMatch(/<h2 [^>]*class="[^"]*\bbreak-words\b/);
  });
});
