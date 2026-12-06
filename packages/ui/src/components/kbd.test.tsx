import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Kbd } from "./kbd";

describe("Kbd", () => {
  it("renders a <kbd> with its keys", () => {
    expect(renderToStaticMarkup(<Kbd>⌘K</Kbd>)).toMatch(
      /^<kbd[^>]*>⌘K<\/kbd>$/,
    );
  });

  it("uses the small radius token", () => {
    expect(renderToStaticMarkup(<Kbd>K</Kbd>)).toMatch(
      /class="[^"]*\brounded-small\b/,
    );
  });
});
