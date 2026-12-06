import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { IconButton } from "./icon-button";

describe("IconButton", () => {
  it("is a button named by its label, with a decorative icon", () => {
    const html = renderToStaticMarkup(
      <IconButton icon="pencil" label="Edit" />,
    );
    expect(html).toMatch(/^<button/);
    expect(html).toContain('type="button"');
    expect(html).toContain('aria-label="Edit"');
    expect(html).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(html).toContain('data-variant="surface"');
  });

  it("has a ghost variant and keeps native attributes", () => {
    const html = renderToStaticMarkup(
      <IconButton icon="close" label="Close" variant="ghost" disabled />,
    );
    expect(html).toContain('data-variant="ghost"');
    expect(html).toContain('disabled=""');
  });
});
