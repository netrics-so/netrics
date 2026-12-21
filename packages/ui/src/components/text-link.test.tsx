import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { fromServer } from "../test/server-element";

import { TextLink, textLinkClassName } from "./text-link";

describe("TextLink", () => {
  it("is an <a> with the text-link rule, in the text's size by default", () => {
    const html = renderToStaticMarkup(
      <TextLink href="/signup">Create one</TextLink>,
    );
    expect(html).toMatch(/^<a href="\/signup"[^>]*>Create one<\/a>$/);
    expect(html).toContain('data-slot="text-link"');
    expect(html).toContain('class="text-link"');
  });

  it("small is 13 px on a 20 px line", () => {
    expect(textLinkClassName("small").split(" ")).toEqual([
      "text-link",
      "text-[13px]",
      "leading-5",
    ]);
    expect(
      renderToStaticMarkup(
        <TextLink href="/forgot-password" size="small">
          Forgot password?
        </TextLink>,
      ),
    ).toContain('data-size="small"');
  });

  it("asChild gives the look to the caller's link, which keeps its href", () => {
    const html = renderToStaticMarkup(
      <TextLink size="small" asChild>
        {fromServer(
          <a href="/status" className="extra">
            Status
          </a>,
        )}
      </TextLink>,
    );
    expect(html).toMatch(/^<a [^>]*>Status<\/a>$/);
    expect(html).toContain('href="/status"');
    expect(html).toContain('class="text-link text-[13px] leading-5 extra"');
    expect(html).toContain('data-slot="text-link"');
  });

  it("passes native attributes to the link", () => {
    const html = renderToStaticMarkup(
      <TextLink href="/x" id="l" data-testid="link" aria-describedby="d">
        x
      </TextLink>,
    );
    expect(html).toContain('id="l"');
    expect(html).toContain('data-testid="link"');
    expect(html).toContain('aria-describedby="d"');
  });
});
