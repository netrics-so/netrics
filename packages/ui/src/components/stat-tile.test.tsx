import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { StatTile } from "./stat-tile";

describe("StatTile", () => {
  it("pairs its label with the value, in tabular numerals", () => {
    const html = renderToStaticMarkup(
      <StatTile
        label="Revenue"
        value="€12,480"
        description="last 30 days"
        trend={<span>+12%</span>}
      />,
    );
    expect(html).toMatch(/^<dl/);
    expect(html).toMatch(/<dt[^>]*>Revenue<\/dt>/);
    expect(html).toMatch(
      /<dd[^>]*tabular-nums[^>]*><span[^>]*>€12,480<\/span><\/dd>/,
    );
    // Truncated values can still be read in full (Truncate).
    expect(html).toMatch(
      /<span[^>]*data-slot="truncate"[^>]*title="€12,480"[^>]*>€12,480<\/span>/,
    );
    expect(html).toContain("last 30 days");
    expect(html).toContain("<span>+12%</span>");
  });

  it("leaves out the footer without note and trend", () => {
    const html = renderToStaticMarkup(<StatTile label="Sources" value="12" />);
    expect(html.match(/<dd/g)).toHaveLength(1);
  });

  it("wraps a long label instead of overflowing", () => {
    const html = renderToStaticMarkup(
      <StatTile label="Durchschnittlicher Bestellwert" value="1" />,
    );
    expect(html).toMatch(/<dt[^>]*class="[^"]*\bbreak-words\b/);
  });
});
