import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { EmptyState } from "./empty-state";

describe("EmptyState", () => {
  it("shows icon, title, description and action", () => {
    const html = renderToStaticMarkup(
      <EmptyState
        icon="plug"
        title="No sources yet"
        description="Connect your first source."
        action={<button type="button">Add source</button>}
      />,
    );
    expect(html).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(html).toContain("No sources yet");
    expect(html).toContain("Connect your first source.");
    expect(html).toContain(">Add source</button>");
  });

  it("leaves out what it is not given", () => {
    const html = renderToStaticMarkup(
      <EmptyState icon="inbox" title="Nothing here" />,
    );
    expect(html.match(/<p[ >]/g)).toHaveLength(1);
    expect(html).not.toContain("<button");
  });

  it("draws the icon tile with the control radius and wraps long titles", () => {
    const html = renderToStaticMarkup(
      <EmptyState icon="inbox" title="Nothing here" />,
    );
    expect(html).toMatch(/<span class="[^"]*\brounded-control\b[^"]*"><svg/);
    expect(html).toMatch(
      /<p class="[^"]*\bbreak-words\b[^"]*">Nothing here<\/p>/,
    );
  });
});
