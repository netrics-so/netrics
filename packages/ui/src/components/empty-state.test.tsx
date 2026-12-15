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

  it("puts two actions side by side in a row that wraps, centred, within the box", () => {
    const html = renderToStaticMarkup(
      <EmptyState
        icon="inbox"
        title="Nothing here"
        action={
          <>
            <button type="button">Weiteren koppeln</button>
            <button type="button">Bildschirme öffnen</button>
          </>
        }
      />,
    );
    const row = html.match(/<div class="([^"]*)"><button/);
    expect(row).not.toBeNull();
    for (const name of ["flex-wrap", "justify-center", "max-w-full"])
      expect(row![1]!.split(" ")).toContain(name);
    expect(html.match(/<button/g)).toHaveLength(2);
  });
});
