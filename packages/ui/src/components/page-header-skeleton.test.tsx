// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";

import { cleanup, mount } from "../test/dom";

import { PageHeaderSkeleton } from "./page-header-skeleton";

afterEach(cleanup);

describe("PageHeaderSkeleton", () => {
  const html = renderToStaticMarkup(
    <PageHeaderSkeleton loadingLabel="Loading" />,
  );

  it("announces the loading with the given label", async () => {
    expect(html).toContain('role="status"');
    // The Spinner's words come once it is on the page (spinner.tsx).
    const { container } = await mount(
      <PageHeaderSkeleton loadingLabel="Loading" />,
    );
    expect(container.querySelector('[role="status"]')?.textContent).toBe(
      "Loading",
    );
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
