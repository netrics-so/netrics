// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  cleanup,
  click,
  expectDisabledWithReason,
  mount,
  press,
} from "../test/dom";

import { IconButton } from "./icon-button";

afterEach(cleanup);

describe("IconButton", () => {
  it("is a button named by its label, with a decorative icon", () => {
    const html = renderToStaticMarkup(
      <IconButton icon="pencil" label="Edit" />,
    );
    expect(html).toMatch(/^<button/);
    expect(html).toContain('type="button"');
    expect(html).toContain('aria-label="Edit"');
    expect(html).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(html).toContain('data-variant="surface"');
  });

  it("has a ghost variant and keeps native attributes", () => {
    const html = renderToStaticMarkup(
      <IconButton icon="close" label="Close" variant="ghost" disabled />,
    );
    expect(html).toContain('data-variant="ghost"');
    expect(html).toContain('disabled=""');
  });

  it("disabled with a reason: focusable, described, shows label and reason, does nothing", async () => {
    const onClick = vi.fn();
    const onSubmit = vi.fn((event: Event) => event.preventDefault());
    await mount(
      <form onSubmit={(event) => onSubmit(event.nativeEvent)}>
        <IconButton
          icon="trash"
          label="Delete"
          type="submit"
          disabled
          disabledReason="Only owners can delete"
          onClick={onClick}
          data-testid="remove"
        />
      </form>,
    );
    const button = document.querySelector<HTMLElement>(
      '[data-testid="remove"]',
    )!;
    expect(button.getAttribute("aria-label")).toBe("Delete");
    await expectDisabledWithReason(button, "Only owners can delete");
    expect(
      document.querySelector('[data-slot="tooltip-content"]')?.textContent,
    ).toContain("Delete");
    await click(button);
    await press("Enter", {}, button);
    expect(onClick).not.toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
