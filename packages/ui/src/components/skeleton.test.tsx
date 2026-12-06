import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Skeleton } from "./skeleton";

describe("Skeleton", () => {
  it("is hidden from assistive technology", () => {
    expect(renderToStaticMarkup(<Skeleton />)).toContain('aria-hidden="true"');
  });

  it("lets the caller size it", () => {
    const html = renderToStaticMarkup(<Skeleton className="h-10 w-1/2" />);
    expect(html).toMatch(/class="[^"]*\bh-10\b/);
    expect(html).not.toMatch(/class="[^"]*\bh-3\b/);
    expect(html).toContain("w-1/2");
  });
});
