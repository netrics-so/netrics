import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { PageHeaderSkeleton } from "./page-header-skeleton";

describe("PageHeaderSkeleton", () => {
  const html = renderToStaticMarkup(
    <PageHeaderSkeleton loadingLabel="Loading" />,
  );

  it("announces the loading with the given label", () => {
    expect(html).toContain('role="status"');
    expect(html).toContain(">Loading<");
  });

  it("names nothing the page would rename: no heading, no link, no button", () => {
    expect(html).not.toMatch(/<h[1-6]|<a |<button/);
  });

  it("draws the breadcrumb's and the title's shapes", () => {
    expect(html.match(/data-slot="skeleton"/g)).toHaveLength(2);
  });

  it("passes native attributes to its root", () => {
    expect(
      renderToStaticMarkup(
        <PageHeaderSkeleton loadingLabel="Loading" data-testid="head" />,
      ),
    ).toMatch(/^<div data-testid="head"/);
  });
});
