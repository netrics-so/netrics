import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { HeaderSkeleton } from "./header-skeleton";

describe("HeaderSkeleton", () => {
  const html = renderToStaticMarkup(<HeaderSkeleton loadingLabel="Loading" />);

  it("announces the loading with the given label", () => {
    expect(html).toContain('role="status"');
    expect(html).toContain(">Loading<");
  });

  it("names nothing the page would rename: no heading, no link, no button", () => {
    expect(html).not.toMatch(/<h[1-6]|<a |<button/);
  });
});
