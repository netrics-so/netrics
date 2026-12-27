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

import { AddTile } from "./add-tile";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";

afterEach(cleanup);

const classesOf = (html: string) =>
  html.match(/^<button[^>]* class="([^"]*)"/)![1]!.split(" ");

describe("AddTile", () => {
  it("is a button with the icon over its words; a click selects it", async () => {
    const onSelect = vi.fn();
    await mount(
      <AddTile
        icon="widget-metric"
        label="Number"
        aria-label="Add Number"
        onSelect={onSelect}
        data-testid="tile"
      />,
    );
    const tile = document.querySelector<HTMLElement>('[data-testid="tile"]')!;
    expect(tile.tagName).toBe("BUTTON");
    expect(tile.getAttribute("type")).toBe("button");
    expect(tile.getAttribute("aria-label")).toBe("Add Number");
    expect(tile.textContent).toBe("Number");
    expect(tile.querySelector("svg[aria-hidden='true']")).not.toBeNull();
    await click(tile);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("a disabled tile is focusable with its own reason", async () => {
    const onSelect = vi.fn();
    const onPointerDown = vi.fn();
    await mount(
      <AddTile
        icon="widget-gauge"
        label="Goal"
        disabledReason="Add a goal first"
        onSelect={onSelect}
        onPointerDown={onPointerDown}
        draggable
        data-testid="tile"
      />,
    );
    const tile = document.querySelector<HTMLElement>('[data-testid="tile"]')!;
    await expectDisabledWithReason(tile, "Add a goal first");
    expect(tile.tabIndex).toBe(0);
    await click(tile);
    await press("Enter", {}, tile);
    await press(" ", {}, tile);
    tile.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    expect(onSelect).not.toHaveBeenCalled();
    // No drag starts from a tile that cannot be added.
    expect(onPointerDown).not.toHaveBeenCalled();
  });

  it("no raw pixel type size: the class list holds a token size", () => {
    const tile = classesOf(
      renderToStaticMarkup(
        <AddTile icon="widget-metric" label="Number" onSelect={() => {}} />,
      ),
    );
    expect(tile).toContain("text-xs");
    const compact = classesOf(
      renderToStaticMarkup(
        <AddTile
          icon="plus"
          label="Widget hinzufügen"
          size="compact"
          onSelect={() => {}}
        />,
      ),
    );
    expect(compact).toContain("text-2xs");
    for (const classes of [tile, compact])
      expect(classes.filter((name) => /^text-\[\d/.test(name))).toEqual([]);
  });

  it("draggable keeps a touch drag from scrolling; the default takes none", () => {
    const plain = classesOf(
      renderToStaticMarkup(
        <AddTile icon="widget-metric" label="Number" onSelect={() => {}} />,
      ),
    );
    expect(plain).not.toContain("touch-none");
    const draggable = classesOf(
      renderToStaticMarkup(
        <AddTile
          icon="widget-metric"
          label="Number"
          onSelect={() => {}}
          draggable
        />,
      ),
    );
    expect(draggable).toContain("touch-none");
  });

  it("as a popover's trigger it takes the trigger's props and opens the list", async () => {
    await mount(
      <Popover>
        <PopoverTrigger
          render={
            <AddTile
              size="compact"
              icon="plus"
              label="Add widget"
              data-testid="add"
            />
          }
        />
        <PopoverContent aria-label="Widgets">
          <p data-testid="list">Metric</p>
        </PopoverContent>
      </Popover>,
    );
    const tile = document.querySelector<HTMLElement>('[data-testid="add"]')!;
    expect(tile.getAttribute("data-size")).toBe("compact");
    expect(document.querySelector('[data-testid="list"]')).toBeNull();
    await click(tile);
    expect(tile.getAttribute("aria-expanded")).toBe("true");
    expect(document.querySelector('[data-testid="list"]')).not.toBeNull();
  });
});
