import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Heading } from "./heading";

describe("Heading", () => {
  it("is an h2 by default and an h3 at level 3", () => {
    expect(renderToStaticMarkup(<Heading>Basics</Heading>)).toMatch(
      /^<h2[^>]*data-slot="heading"[^>]*>Basics<\/h2>$/,
    );
    expect(renderToStaticMarkup(<Heading level={3}>Headers</Heading>)).toMatch(
      /^<h3[^>]*>Headers<\/h3>$/,
    );
  });

  it("is a focus target for script without a ring", () => {
    const html = renderToStaticMarkup(<Heading tabIndex={-1}>Login</Heading>);
    expect(html).toContain('tabindex="-1"');
    expect(html).toMatch(/class="[^"]*\boutline-none\b/);
    expect(renderToStaticMarkup(<Heading>Login</Heading>)).not.toContain(
      "outline-none",
    );
  });

  it("breaks a long word instead of widening the page", () => {
    expect(renderToStaticMarkup(<Heading>{"x".repeat(200)}</Heading>)).toMatch(
      /class="[^"]*\bbreak-words\b/,
    );
  });
});
