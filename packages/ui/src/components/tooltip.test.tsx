import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Tooltip } from "./tooltip";

describe("Tooltip", () => {
  it("renders its trigger as is and the content only when open", () => {
    const html = renderToStaticMarkup(
      <Tooltip content="Edit source">
        <button type="button" aria-label="Edit">
          e
        </button>
      </Tooltip>,
    );
    expect(html).toMatch(/^<button/);
    expect(html).toContain('aria-label="Edit"');
    expect(html).not.toContain("Edit source");
  });
});
