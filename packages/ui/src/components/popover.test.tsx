// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { createRef, useState } from "react";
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

  it("opens beside an anchor of the caller's when no trigger of its own opened it", async () => {
    const anchor = createRef<HTMLButtonElement>();
    function Anchored() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" ref={anchor} data-testid="more">
            More
          </button>
          <button
            type="button"
            data-testid="open"
            onClick={() => setOpen(true)}
          >
            Shortcuts
          </button>
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverContent anchor={anchor} aria-label="Keyboard shortcuts">
              <p>Save ⌘S</p>
            </PopoverContent>
          </Popover>
        </>
      );
    }
    await mount(<Anchored />);
    // The anchor's box: 80 × 32 px at (300, 200).
    anchor.current!.getBoundingClientRect = () =>
      DOMRect.fromRect({ x: 300, y: 200, width: 80, height: 32 });
    expect(content()).toBeNull();
    await click(document.querySelector('[data-testid="open"]')!);
    expect(content()?.getAttribute("aria-label")).toBe("Keyboard shortcuts");
    // Placed from the anchor's box, not left unanchored at the corner
    // (Task 8 re-review B-M3): the anchor's size and its left edge.
    await settle(20);
    const positioner = content()!.parentElement!;
    expect(positioner.style.getPropertyValue("--anchor-width")).toBe("80px");
    expect(positioner.style.getPropertyValue("--anchor-height")).toBe("32px");
    expect(positioner.style.transform).toMatch(/^translate\(300px, /);
    await press("Escape");
    await settle(20);
    expect(content()).toBeNull();
  });
});
