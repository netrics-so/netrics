// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";

import { cleanup, click, mount, press, settle } from "../test/dom";

import { Popover, PopoverContent, PopoverTrigger } from "./popover";

afterEach(cleanup);

function Example() {
  return (
    <Popover>
      <PopoverTrigger data-testid="trigger">Details</PopoverTrigger>
      <PopoverContent side="top" align="start" aria-label="Sync details">
        <p>Last sync 2 minutes ago.</p>
      </PopoverContent>
    </Popover>
  );
}

const trigger = () =>
  document.querySelector<HTMLElement>('[data-testid="trigger"]')!;
const content = () =>
  document.querySelector<HTMLElement>('[data-slot="popover-content"]');

describe("Popover", () => {
  it("renders only its trigger on the server", () => {
    const html = renderToStaticMarkup(<Example />);
    expect(html).toMatch(/^<button/);
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain("Last sync");
  });

  it("opens its content on the side and alignment asked for", async () => {
    await mount(<Example />);
    await click(trigger());
    const popup = content()!;
    expect(popup.textContent).toBe("Last sync 2 minutes ago.");
    expect(popup.getAttribute("aria-label")).toBe("Sync details");
    expect(popup.dataset.side).toBe("top");
    expect(popup.dataset.align).toBe("start");
  });

  it("closes on Escape and gives focus back to its trigger", async () => {
    await mount(<Example />);
    trigger().focus();
    await click(trigger());
    await settle(20);
    await press("Escape");
    await settle(20);
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(trigger());
  });
});
