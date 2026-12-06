import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Spinner } from "./spinner";

describe("Spinner", () => {
  it("is a status with its label", () => {
    const html = renderToStaticMarkup(<Spinner label="Loading sources" />);
    expect(html).toMatch(/^<span[^>]*role="status"/);
    expect(html).toContain("Loading sources");
    expect(html).toMatch(/aria-hidden="true"[^>]*data-slot="spinner-mark"/);
  });
});
