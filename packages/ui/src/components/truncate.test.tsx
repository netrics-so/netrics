import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Truncate } from "./truncate";

describe("Truncate", () => {
  it("cuts one line with an ellipsis and keeps the full text in its title", () => {
    const name = "Ausgesprochen langer Workspace-Name für Überlaufprüfungen 60";
    const html = renderToStaticMarkup(
      <Truncate data-testid="name" aria-hidden="true">
        {name}
      </Truncate>,
    );
    expect(html).toMatch(/^<span/);
    expect(html).toContain(`title="${name}"`);
    expect(html).toContain('data-testid="name"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('data-slot="truncate"');
    // Shrinks inside flex and grid, one line, ellipsis.
    expect(html).toMatch(/class="[^"]*\bmin-w-0\b/);
    expect(html).toMatch(/class="[^"]*\btruncate\b/);
    expect(html).toContain(`>${name}</span>`);
  });

  it("renders a div when asked and keeps extra classes", () => {
    const html = renderToStaticMarkup(
      <Truncate as="div" className="font-semibold">
        Revenue
      </Truncate>,
    );
    expect(html).toMatch(/^<div[^>]*title="Revenue"/);
    expect(html).toMatch(/class="[^"]*\bfont-semibold\b/);
  });
});
