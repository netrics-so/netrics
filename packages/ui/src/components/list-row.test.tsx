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
    // The selected ground follows the attribute.
    expect(one.className).toContain("aria-[current]:bg-subtle");
  });

  it("with onSelect: a button with the hover ground and the focus ring, by class", async () => {
    const onSelect = vi.fn();
    await mount(
      <ListRow
        onSelect={onSelect}
        aria-label="Slide 1 of 3: Welcome, 10 seconds"
        data-testid="row"
      >
        Welcome
      </ListRow>,
    );
    const row = document.querySelector<HTMLElement>('[data-testid="row"]')!;
    expect(row.tagName).toBe("BUTTON");
    expect(row.getAttribute("type")).toBe("button");
    expect(row.getAttribute("aria-label")).toBe(
      "Slide 1 of 3: Welcome, 10 seconds",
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
