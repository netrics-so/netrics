import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Actions } from "./actions";
import { Button } from "./button";

describe("Actions", () => {
  it("is a wrapping row whose buttons are 44 px high on phones", () => {
    const html = renderToStaticMarkup(
      <Actions>
        <Button>Save</Button>
        <Button variant="secondary">Cancel</Button>
      </Actions>,
    );
    expect(html).toMatch(/^<div data-slot="actions" class="[^"]*\bflex-wrap\b/);
    // The buttons' own phone height (Button), nothing the row adds.
    expect(html.match(/max-phone:min-h-11/g)).toHaveLength(2);
    expect(html).not.toContain("justify-end");
    expect(html.match(/data-slot="button"/g)).toHaveLength(2);
  });

  it("can sit at the end of the row", () => {
    const html = renderToStaticMarkup(
      <Actions align="end">
        <Button>Save</Button>
      </Actions>,
    );
    expect(html).toContain("justify-end");
  });

  it("passes native attributes to its root", () => {
    const html = renderToStaticMarkup(
      <Actions data-testid="row" aria-label="Form actions" id="a">
        <Button>Save</Button>
      </Actions>,
    );
    expect(html).toMatch(
      /^<div data-testid="row" aria-label="Form actions" id="a" data-slot="actions"/,
    );
  });

  it("besideFields: from 720 px an empty label line stands above the buttons", () => {
    const html = renderToStaticMarkup(
      <Actions besideFields data-testid="remove">
        <Button>Remove</Button>
      </Actions>,
    );
    expect(html).toMatch(
      /^<div data-testid="remove" data-slot="actions" class="[^"]*\bflex-col\b/,
    );
    const space =
      html.match(/<span[^>]*data-slot="actions-label-space"[^>]*>/)?.[0] ?? "";
    // Hidden from assistive technology, the label's height, phones none.
    expect(space).toContain('aria-hidden="true"');
    expect(space).toContain("leading-5");
    expect(space).toContain("invisible");
    expect(space).toContain("max-phone:hidden");
    // The button keeps its own 44 px on phones.
    expect(html.match(/max-phone:min-h-11/g)).toHaveLength(1);
    expect(
      renderToStaticMarkup(
        <Actions>
          <Button>Save</Button>
        </Actions>,
      ),
    ).not.toContain("actions-label-space");
  });
});
