import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Textarea } from "./textarea";

describe("Textarea", () => {
  it("is a native textarea with the input's look", () => {
    const html = renderToStaticMarkup(
      <Textarea name="note" rows={3} defaultValue="Hello" />,
    );
    expect(html).toMatch(/^<textarea/);
    expect(html).toContain('data-slot="textarea"');
    expect(html).toContain('name="note"');
    expect(html).toContain(">Hello</textarea>");
    expect(html).toMatch(/class="[^"]*\brounded-control\b/);
    expect(html).toContain("focus-visible:field-focus");
    expect(html).toContain("aria-invalid:field-invalid");
  });
});
