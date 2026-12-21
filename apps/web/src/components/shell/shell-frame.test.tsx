// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ShellBar, ShellContent } from "./shell-frame";

/*
 * The shell's bar frame and content container, shared by the workspace
 * shell and the site frame: one copy of their class lists.
 */

const dom = (html: string) => {
  const template = new DOMParser().parseFromString(html, "text/html");
  return template.body.firstElementChild!;
};

describe("ShellBar", () => {
  it("is the header grid whose first column is the menu's width", () => {
    const bar = dom(
      renderToStaticMarkup(
        <ShellBar data-testid="bar" aria-label="Top">
          <span>logo</span>
        </ShellBar>,
      ),
    );
    expect(bar.tagName).toBe("HEADER");
    expect(bar.getAttribute("data-testid")).toBe("bar");
    expect(bar.getAttribute("aria-label")).toBe("Top");
    expect(bar.className).toContain(
      "grid-cols-[var(--menu-width)_auto_minmax(0,1fr)_auto]",
    );
    expect(bar.className).toContain(
      "max-phone:grid-cols-[auto_minmax(0,1fr)_auto]",
    );
    expect(bar.textContent).toBe("logo");
  });
});

describe("ShellContent", () => {
  it("is the main content container with the top-left corner rounded by default", () => {
    const main = dom(
      renderToStaticMarkup(
        <ShellContent aria-label="Page">
          <p>page</p>
        </ShellContent>,
      ),
    );
    expect(main.tagName).toBe("MAIN");
    expect(main.id).toBe("main");
    expect(main.getAttribute("data-testid")).toBe("content");
    expect(main.getAttribute("aria-label")).toBe("Page");
    expect(main.className).toBe(
      "min-w-0 overflow-auto overscroll-contain rounded-tl-frame bg-surface outline-none max-phone:rounded-t-frame",
    );
  });

  it("rounds both top corners without a menu, and takes the page padding", () => {
    const main = dom(
      renderToStaticMarkup(
        <ShellContent corners="both" className="px-4">
          <p>page</p>
        </ShellContent>,
      ),
    );
    expect(main.className.split(" ")).toContain("rounded-t-frame");
    expect(main.className).not.toContain("rounded-tl-frame");
    expect(main.className.split(" ")).toContain("px-4");
  });
});
