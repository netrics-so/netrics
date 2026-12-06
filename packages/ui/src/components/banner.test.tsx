import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Banner } from "./banner";

describe("Banner", () => {
  it("shows its tone, icon, title, text and action", () => {
    const html = renderToStaticMarkup(
      <Banner
        tone="warning"
        title="Apple Ads is 2 hours behind"
        action={<button type="button">Retry</button>}
      >
        The provider is rate-limiting.
      </Banner>,
    );
    expect(html).toContain('data-tone="warning"');
    expect(html).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(html).toContain("Apple Ads is 2 hours behind");
    expect(html).toContain("The provider is rate-limiting.");
    expect(html).toContain(">Retry</button>");
  });

  it("needs only a title", () => {
    for (const tone of ["warning", "error", "info"] as const) {
      const html = renderToStaticMarkup(
        <Banner tone={tone} title="Heads up" />,
      );
      expect(html).toContain(`data-tone="${tone}"`);
      expect(html).toContain("Heads up");
    }
  });

  it("passes native attributes such as role", () => {
    expect(
      renderToStaticMarkup(<Banner tone="error" title="Failed" role="alert" />),
    ).toContain('role="alert"');
  });
});
