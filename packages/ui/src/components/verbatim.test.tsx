// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Verbatim } from "./verbatim";

/*
 * A value read and copied exactly (an address in a sentence): never
 * hyphenated, breaks after @ . / _ only, never right after a "-", and
 * its text is the value unchanged.
 */

function element(value: string): HTMLElement {
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(
    <p className="hyphens-auto">
      We sent a link to <Verbatim data-testid="v">{value}</Verbatim>.
    </p>,
  );
  return host.querySelector('[data-testid="v"]')!;
}

describe("Verbatim", () => {
  it("is never hyphenated, may break anywhere without a mark, and is not translated", () => {
    const html = renderToStaticMarkup(<Verbatim>a@b.c</Verbatim>);
    expect(html).toMatch(/class="[^"]*\bhyphens-none\b/);
    expect(html).toContain("[overflow-wrap:anywhere]");
    expect(html).toContain('translate="no"');
    expect(html).toContain('data-slot="verbatim"');
  });

  it("its text is the value unchanged, so it reads and copies whole", () => {
    for (const value of [
      "robin.lastname@example.org",
      "e2e-entry-86c8163d-e044-4209@example.com",
      "https://example.org/a_b/c-d",
      "-lead-and-trail-",
      "",
    ])
      expect(element(value).textContent).toBe(value);
  });

  it("offers a break after @ and . (and / _), none inside the parts", () => {
    const v = element("dana.mueller@example.org");
    expect(v.innerHTML).toBe("dana.<wbr>mueller@<wbr>example.<wbr>org");
  });

  it("holds each - together with the next character: no line ends on it", () => {
    const v = element("a-b-c@x.org");
    const held = [...v.querySelectorAll("span")].map((s) => [
      s.textContent,
      s.className,
    ]);
    expect(held).toEqual([
      ["-b", "whitespace-nowrap"],
      ["-c", "whitespace-nowrap"],
    ]);
    // A trailing "-" has nothing to hold on to and stays plain text.
    expect(element("x-").innerHTML).toBe("x-");
  });

  it("passes native attributes and an aria label through", () => {
    const html = renderToStaticMarkup(
      <Verbatim id="a" aria-label="Address" data-testid="t">
        x
      </Verbatim>,
    );
    expect(html).toContain('id="a"');
    expect(html).toContain('aria-label="Address"');
    expect(html).toContain('data-testid="t"');
  });
});
