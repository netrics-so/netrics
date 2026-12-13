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

describe("Textarea code", () => {
  it("never wraps, scrolls inside itself and has no spelling marks", () => {
    const html = renderToStaticMarkup(
      <Textarea code rows={8} defaultValue={`{"a":"${"x".repeat(2000)}"}`} />,
    );
    expect(html).toContain('wrap="off"');
    expect(html).toContain('spellCheck="false"');
    expect(html).toContain('autoCorrect="off"');
    expect(html).toContain('data-code="true"');
    expect(html).toMatch(/class="[^"]*\bwhitespace-pre\b/);
    expect(html).toMatch(/class="[^"]*\boverflow-auto\b/);
    expect(html).toMatch(/class="[^"]*\bmax-h-96\b/);
    expect(html).toMatch(/class="[^"]*\bfont-mono\b/);
    // Its width is the field's, never its content's.
    expect(html).toMatch(/class="[^"]*\bw-full\b/);
    expect(html).toMatch(/class="[^"]*\bmin-w-0\b/);
    expect(html).toMatch(/class="[^"]*\bfield-sizing-fixed\b/);
    expect(html).not.toContain("field-sizing-content");
  });

  it("keeps the plain textarea growing with its content", () => {
    const html = renderToStaticMarkup(<Textarea />);
    expect(html).toContain("field-sizing-content");
    expect(html).not.toContain("wrap=");
    expect(html).not.toContain("data-code");
  });
});
