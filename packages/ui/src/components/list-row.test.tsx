// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { cleanup, click, mount } from "../test/dom";

import { ListRow } from "./list-row";

afterEach(cleanup);

describe("ListRow", () => {
  it("current sets aria-current", async () => {
    await mount(
      <>
        <ListRow current onSelect={() => {}} data-testid="one">
          Welcome
        </ListRow>
        <ListRow onSelect={() => {}} data-testid="two">
          Revenue
        </ListRow>
      </>,
    );
    const one = document.querySelector('[data-testid="one"]')!;
    const two = document.querySelector('[data-testid="two"]')!;
    expect(one.getAttribute("aria-current")).toBe("true");
    expect(two.hasAttribute("aria-current")).toBe(false);
    // The subtle ground (and the bar) follow the attribute.
    expect(one.className).toContain("aria-[current]:bg-subtle");
  });

  it("marks the current row by more than its ground: an ink bar at its start, kept in forced colours", async () => {
    await mount(
      <ListRow current onSelect={() => {}} data-testid="one">
        Welcome
      </ListRow>,
    );
    const classes = document
      .querySelector('[data-testid="one"]')!
      .className.split(" ");
    // A bar of ink (about 16:1 on the surface, WCAG 1.4.11), shown only
    // on the current row: a shape, not a colour change alone.
    for (const part of [
      "before:hidden",
      "aria-[current]:before:block",
      "before:bg-ink",
      "before:w-0.75",
      "before:rounded-full",
    ])
      expect(classes).toContain(part);
    // Forced colours replace grounds: the bar keeps its colour, the
    // system's selection colour (Highlight).
    for (const part of [
      "forced-colors:before:[forced-color-adjust:none]",
      "forced-colors:before:bg-system-selected",
    ])
      expect(classes).toContain(part);
  });

  it("with onSelect: a button with the hover ground and the focus ring, by class", async () => {
    const onSelect = vi.fn();
    await mount(
      <ListRow
        onSelect={onSelect}
        aria-label="Welcome, slide 1 of 3, 10 seconds"
        data-testid="row"
      >
        Welcome
      </ListRow>,
    );
    const row = document.querySelector<HTMLElement>('[data-testid="row"]')!;
    expect(row.tagName).toBe("BUTTON");
    expect(row.getAttribute("type")).toBe("button");
    expect(row.getAttribute("aria-label")).toBe(
      "Welcome, slide 1 of 3, 10 seconds",
    );
    const classes = row.className.split(" ");
    expect(classes).toContain("hover:bg-fill");
    expect(classes).toContain("focus-visible:focus-ring");
    await click(row);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("without onSelect it is static: no button, no hover", () => {
    const html = renderToStaticMarkup(
      <ListRow data-testid="row">Welcome</ListRow>,
    );
    expect(html).not.toContain("<button");
    expect(html).not.toContain("hover:");
  });

  it("leading, description and trailing sit in order; trailing is outside the button", async () => {
    await mount(
      <ListRow
        onSelect={() => {}}
        leading={<span data-testid="thumb" />}
        description={<span>10 s</span>}
        trailing={<button type="button">Edit slide 1</button>}
        data-testid="row"
      >
        Welcome
      </ListRow>,
    );
    const row = document.querySelector<HTMLElement>('[data-testid="row"]')!;
    expect(row.querySelector('[data-testid="thumb"]')).not.toBeNull();
    expect(row.textContent).toBe("Welcome10 s");
    const edit = document.querySelector<HTMLElement>(
      "button:not([data-testid])",
    )!;
    expect(edit.textContent).toBe("Edit slide 1");
    expect(row.contains(edit)).toBe(false);
    expect(edit.parentElement).toBe(row.parentElement);
  });
});
