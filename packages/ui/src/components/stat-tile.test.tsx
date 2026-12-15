// @vitest-environment jsdom
import { act } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { cleanup, click, mount } from "../test/dom";

import { StatTile, StatTileGroup, type StatTileTone } from "./stat-tile";

afterEach(cleanup);

const noop = () => {};

const COMPACT_COLUMNS =
  "grid-cols-[repeat(auto-fit,minmax(max(10.375rem,calc(50%_-_0.25rem)),1fr))]";

/**
 * The markup of StatTile before it could be a toggle (Task 9), with the
 * compact classes a group on a phone switches on (#1187), and its
 * label's text in a Truncate that wraps between words (#1192 fix round 1).
 */
const BEFORE_FULL =
  '<dl data-slot="stat-tile" class="m-0 flex min-w-0 flex-col rounded-card bg-background px-[18px] py-4 tile-compact:min-h-11 tile-compact:flex-row tile-compact:items-center tile-compact:gap-2 tile-compact:rounded-control tile-compact:px-2.5 tile-compact:py-1.5" data-testid="tile" aria-describedby="why" id="rev"><dt class="flex min-w-0 items-baseline text-[13px] text-ink-muted tile-compact:flex-1 tile-compact:items-center tile-compact:leading-4"><span data-slot="truncate" class="block min-w-0 overflow-hidden text-ellipsis [overflow-wrap:break-word] [hyphenate-limit-chars:8_4_4] [white-space:var(--truncate-wrap,nowrap)] [contain:var(--truncate-contain,none)] flex-1 [--truncate-wrap:normal] hyphens-manual tile-compact:[overflow-wrap:normal]">Revenue</span></dt><dd class="m-0 mt-1.5 min-w-0 text-[26px] leading-8 font-semibold tracking-[-0.02em] text-ink tabular-nums tile-compact:mt-0 tile-compact:max-w-[40%] tile-compact:shrink-0 tile-compact:text-base tile-compact:leading-5 tile-compact:tracking-normal"><span data-slot="truncate" class="block min-w-0 overflow-hidden text-ellipsis [overflow-wrap:break-word] [hyphenate-limit-chars:8_4_4] hyphens-auto [white-space:var(--truncate-wrap,nowrap)] [contain:var(--truncate-contain,none)]">€12,480</span></dd><dd class="m-0 mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted tile-compact:sr-only"><span>+12%</span><span>last 30 days</span></dd></dl>';
const BEFORE_BARE =
  '<dl data-slot="stat-tile" class="m-0 flex min-w-0 flex-col rounded-card bg-background px-[18px] py-4 tile-compact:min-h-11 tile-compact:flex-row tile-compact:items-center tile-compact:gap-2 tile-compact:rounded-control tile-compact:px-2.5 tile-compact:py-1.5"><dt class="flex min-w-0 items-baseline text-[13px] text-ink-muted tile-compact:flex-1 tile-compact:items-center tile-compact:leading-4"><span data-slot="truncate" class="block min-w-0 overflow-hidden text-ellipsis [overflow-wrap:break-word] [hyphenate-limit-chars:8_4_4] [white-space:var(--truncate-wrap,nowrap)] [contain:var(--truncate-contain,none)] flex-1 [--truncate-wrap:normal] hyphens-manual tile-compact:[overflow-wrap:normal]">Sources</span></dt><dd class="m-0 mt-1.5 min-w-0 text-[26px] leading-8 font-semibold tracking-[-0.02em] text-ink tabular-nums tile-compact:mt-0 tile-compact:max-w-[40%] tile-compact:shrink-0 tile-compact:text-base tile-compact:leading-5 tile-compact:tracking-normal"><span data-slot="truncate" class="block min-w-0 overflow-hidden text-ellipsis [overflow-wrap:break-word] [hyphenate-limit-chars:8_4_4] hyphens-auto [white-space:var(--truncate-wrap,nowrap)] [contain:var(--truncate-contain,none)]">12</span></dd></dl>';

describe("StatTile", () => {
  it("pairs its label with the value, in tabular numerals", () => {
    const html = renderToStaticMarkup(
      <StatTile
        label="Revenue"
        value="€12,480"
        description="last 30 days"
        trend={<span>+12%</span>}
      />,
    );
    expect(html).toMatch(/^<dl/);
    expect(html).toMatch(
      /<dt[^>]*>.*<span[^>]*data-slot="truncate"[^>]*>Revenue<\/span><\/dt>/,
    );
    expect(html).toMatch(
      /<dd[^>]*tabular-nums[^>]*><span[^>]*>€12,480<\/span><\/dd>/,
    );
    // A cut value can still be read in full (Truncate's title).
    expect(html).toMatch(/<span[^>]*data-slot="truncate"[^>]*>€12,480<\/span>/);
    expect(html).toContain("last 30 days");
    expect(html).toContain("<span>+12%</span>");
  });

  it("takes an element as its value, such as a time, with its text for the cut title", async () => {
    const html = renderToStaticMarkup(
      <StatTile
        label="Last successful sync"
        value={<time dateTime="2026-12-10T10:00:00Z">2 hours ago</time>}
      />,
    );
    expect(html).toMatch(
      /<span data-slot="truncate"[^>]*><time dateTime="2026-12-10T10:00:00Z">2 hours ago<\/time><\/span>/,
    );
    // Cut, the title still holds the whole text when the caller names it.
    const { container } = await mount(
      <StatTile
        label="Interval"
        value={<span data-testid="v">every 5 minutes (default)</span>}
        valueText="every 5 minutes (default)"
      />,
    );
    const cut = container.querySelector<HTMLElement>(
      'dd [data-slot="truncate"]',
    )!;
    Object.defineProperty(cut, "scrollWidth", { value: 200 });
    Object.defineProperty(cut, "clientWidth", { value: 100 });
    await act(async () => {
      cut.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));
      cut.dispatchEvent(new PointerEvent("pointerenter"));
    });
    expect(cut.getAttribute("title")).toBe("every 5 minutes (default)");
    expect(container.querySelector('[data-testid="v"]')?.textContent).toBe(
      "every 5 minutes (default)",
    );
  });

  it("leaves out the footer without note and trend", () => {
    const html = renderToStaticMarkup(<StatTile label="Sources" value="12" />);
    expect(html.match(/<dd/g)).toHaveLength(1);
  });

  it("wraps a long label between words, never hyphenated; a word wider than a compact tile is cut, its whole text the title", () => {
    const html = renderToStaticMarkup(
      <StatTile label="Durchschnittlicher Bestellwert" value="1" />,
    );
    const text =
      /<span data-slot="truncate" class="([^"]*)"[^>]*>Durchschnittlicher/
        .exec(html)![1]!
        .split(" ");
    // Wraps (Truncate's --truncate-wrap), at a word; inside a word only
    // on a large tile.
    expect(text).toEqual(
      expect.arrayContaining([
        "[--truncate-wrap:normal]",
        "hyphens-manual",
        "tile-compact:[overflow-wrap:normal]",
        "text-ellipsis",
      ]),
    );
    expect(text).not.toContain("hyphens-auto");
  });
});

describe("StatTile as a filter toggle", () => {
  it("without onPressedChange renders the dl exactly as before", () => {
    expect(
      renderToStaticMarkup(
        <StatTile
          label="Revenue"
          value="€12,480"
          description="last 30 days"
          trend={<span>+12%</span>}
          data-testid="tile"
          aria-describedby="why"
          id="rev"
        />,
      ),
    ).toBe(BEFORE_FULL);
    expect(renderToStaticMarkup(<StatTile label="Sources" value="12" />)).toBe(
      BEFORE_BARE,
    );
    // `pressed` alone does not make it a control.
    expect(
      renderToStaticMarkup(<StatTile label="Sources" value="12" pressed />),
    ).toBe(BEFORE_BARE);
  });

  it("with onPressedChange renders a button with aria-pressed and calls it with the opposite value", async () => {
    const change = vi.fn();
    const { container, rerender } = await mount(
      <StatTile
        label="Failing"
        value="2"
        description="since yesterday"
        onPressedChange={change}
        data-testid="failing"
        aria-describedby="why"
      />,
    );
    const button = container.querySelector("button")!;
    expect(button).not.toBeNull();
    expect(container.querySelector("dl")).toBeNull();
    expect(button.getAttribute("type")).toBe("button");
    expect(button.getAttribute("data-slot")).toBe("stat-tile");
    expect(button.getAttribute("aria-pressed")).toBe("false");
    expect(button.getAttribute("data-testid")).toBe("failing");
    // The caller's description, then the tile's line (#1187).
    expect(button.getAttribute("aria-describedby")).toMatch(/^why \S+$/);
    // Its text is the label, the value and the line under them; the line
    // is its description, not part of its name.
    expect(button.textContent).toBe("Failing2since yesterday");
    // Label and value are spans, nothing a button may not hold.
    expect(button.querySelector("dt, dd, div, p")).toBeNull();
    await click(button);
    expect(change).toHaveBeenLastCalledWith(true);

    await rerender(
      <StatTile label="Failing" value="2" pressed onPressedChange={change} />,
    );
    const pressed = container.querySelector("button")!;
    expect(pressed.getAttribute("aria-pressed")).toBe("true");
    // Pressed is the inverted tile (a luminance step, not a hue) and
    // aria-pressed; no check mark (owner decision, fix round 2).
    expect(pressed.querySelector("svg")).toBeNull();
    await click(pressed);
    expect(change).toHaveBeenLastCalledWith(false);
  });

  it("marks its tone with a dot beside the label, the label still saying it", () => {
    const html = renderToStaticMarkup(
      <StatTile label="Failing" value="2" tone="error" />,
    );
    expect(html).toMatch(/^<dl[^>]*data-tone="error"/);
    expect(html).toMatch(
      /data-slot="stat-tile-dot"[^>]*aria-hidden="true"|aria-hidden="true"[^>]*data-slot="stat-tile-dot"/,
    );
    expect(html).toContain("bg-bad");
    expect(
      renderToStaticMarkup(
        <StatTile label="Sources" value="12" tone="default" />,
      ),
    ).toBe(BEFORE_BARE);
  });
});

describe("StatTile pressed look (#1192: inverted)", () => {
  const tile = (pressed: boolean, tone: StatTileTone = "default") =>
    renderToStaticMarkup(
      <StatTile
        label="Failing"
        value="2"
        description="since yesterday"
        tone={tone}
        pressed={pressed}
        onPressedChange={() => {}}
      />,
    );
  const rootClasses = (html: string) =>
    html.match(/^<button[^>]*class="([^"]*)"/)![1]!.split(" ");

  it("a pressed tile has the selected surface and aria-pressed, an unpressed one neither", () => {
    const on = tile(true);
    expect(on).toMatch(/^<button[^>]*aria-pressed="true"/);
    // Inverted: the ink as its fill, its text in on-selected, its line
    // in on-selected-muted; no line around it, no check mark.
    expect(rootClasses(on)).toEqual(
      expect.arrayContaining(["bg-selected", "text-on-selected"]),
    );
    expect(rootClasses(on).filter((c) => /^ring-/.test(c))).toEqual([]);
    expect(on).toContain("text-on-selected-muted");
    expect(on).not.toContain("<svg");
    const off = tile(false);
    expect(off).toMatch(/^<button[^>]*aria-pressed="false"/);
    expect(rootClasses(off)).not.toContain("bg-selected");
    expect(off).not.toContain("on-selected");
    // A resting tile's hover is the faint --subtle, never the pressed
    // fill; a pressed one (the current choice) does not change under the
    // pointer, so its text and dot keep their contrast (fix round 3).
    expect(rootClasses(off)).toContain("hover:bg-subtle");
    expect(rootClasses(on).filter((c) => c.startsWith("hover:"))).toEqual([]);
  });

  it("toggling moves nothing: the same weight, no mark that comes and goes", () => {
    const strip = (html: string) =>
      html.replace(/class="[^"]*"/g, "").replace(/aria-pressed="\w+"/, "");
    // The same elements in both states, only their classes differ.
    expect(strip(tile(true, "error"))).toBe(strip(tile(false, "error")));
    for (const html of [tile(true), tile(false)])
      expect(html).not.toMatch(/font-semibold[^"]*"[^>]*>(?:<[^>]*>)*Failing/);
  });

  it("keeps its tone's dot when pressed, in the shade that reads on the inverted fill, at every size", () => {
    expect(tile(false, "error")).toContain("bg-bad");
    expect(tile(true, "error")).toContain("bg-bad-on-ink");
    expect(tile(true, "ok")).toContain("bg-ok-on-ink");
    expect(tile(true, "warning")).toContain("bg-warn-on-ink");
    // One dot, the same on large and compact tiles.
    expect(
      tile(true, "error").match(/data-slot="stat-tile-dot"/g),
    ).toHaveLength(1);
  });

  it("in forced colours a pressed tile is the system's selected item, its text, line and dot in the selected text colour", () => {
    const on = tile(true, "error");
    expect(rootClasses(on)).toEqual(
      expect.arrayContaining([
        "forced-colors:[forced-color-adjust:none]",
        "forced-colors:bg-system-selected",
        "forced-colors:text-system-on-selected",
        "forced-colors:focus-visible:outline-system-outline",
      ]),
    );
    // Every part that sets its own colour follows it there.
    expect(
      on.match(/forced-colors:text-system-on-selected/g)!.length,
    ).toBeGreaterThanOrEqual(4);
    expect(on).toContain("forced-colors:bg-system-on-selected");
    // A resting tile keeps the system's own colours.
    expect(tile(false, "error")).not.toContain("system-");
  });

  it("focus stays the 2 px ring outside the tile, pressed or not", () => {
    for (const pressed of [true, false])
      expect(rootClasses(tile(pressed))).toContain("focus-visible:focus-ring");
  });

  it("callers cannot override aria-pressed, type or data-slot", () => {
    const html = renderToStaticMarkup(
      <StatTile
        label="Failing"
        value="2"
        onPressedChange={() => {}}
        aria-pressed="mixed"
        data-slot="mine"
        data-testid="failing"
      />,
    );
    expect(html).toMatch(/^<button[^>]*aria-pressed="false"/);
    expect(html).not.toContain('aria-pressed="mixed"');
    expect(html).toMatch(/^<button[^>]*data-slot="stat-tile"/);
    expect(html).not.toContain('data-slot="mine"');
    expect(html).toMatch(/^<button[^>]*type="button"/);
    expect(html).toContain('data-testid="failing"');
  });
});

describe("StatTileGroup on phones (#1187)", () => {
  const group = (html: string) =>
    new DOMParser()
      .parseFromString(html, "text/html")
      .querySelector<HTMLElement>('[data-slot="stat-tile-group"]')!;

  it("a group of filter tiles is compact on phones by default, a group with one plain tile is not", () => {
    const filters = group(
      renderToStaticMarkup(
        <StatTileGroup label="Filter sources">
          <StatTile label="All" value="12" pressed onPressedChange={noop} />
          <StatTile label="Failing" value="2" onPressedChange={noop} />
        </StatTileGroup>,
      ),
    );
    expect(filters.dataset.phoneLayout).toBe("compact");
    // Below 720 px: two tiles per row from 340 px of the group's own
    // width (two least columns of 10.375 rem and the gap), one below it,
    // never more than two.
    expect(filters.className.split(" ")).toContain(COMPACT_COLUMNS);
    const mixed = group(
      renderToStaticMarkup(
        <StatTileGroup label="Filter runs">
          <StatTile label="Runs" value="12" pressed onPressedChange={noop} />
          <StatTile label="Sources failing" value="1" />
        </StatTileGroup>,
      ),
    );
    expect(mixed.dataset.phoneLayout).toBe("stacked");
    expect(mixed.className.split(" ")).toContain("grid-cols-1");
  });

  it('phoneLayout="stacked" never is', () => {
    const stacked = group(
      renderToStaticMarkup(
        <StatTileGroup label="Filter sources" phoneLayout="stacked">
          <StatTile label="All" value="12" pressed onPressedChange={noop} />
          <StatTile label="Failing" value="2" onPressedChange={noop} />
        </StatTileGroup>,
      ),
    );
    expect(stacked.dataset.phoneLayout).toBe("stacked");
    expect(stacked.className.split(" ")).not.toContain(COMPACT_COLUMNS);
  });

  it('phoneLayout="compact" makes a group with a plain tile compact (a figure beside filters, a skeleton)', () => {
    const compact = group(
      renderToStaticMarkup(
        <StatTileGroup label="Filter runs" phoneLayout="compact">
          <StatTile label="Runs" value="–" description="Loading" />
          <StatTile label="Sources failing" value="–" />
        </StatTileGroup>,
      ),
    );
    expect(compact.dataset.phoneLayout).toBe("compact");
    expect(compact.className.split(" ")).toContain(COMPACT_COLUMNS);
    // A plain tile there is one line too, its description out of sight
    // but still read with the figure.
    const description = compact.querySelector("dd:last-child")!;
    expect(description.textContent).toBe("Loading");
    expect(description.className).toContain("tile-compact:sr-only");
  });

  it("a compact tile keeps its description as aria-describedby text", async () => {
    const { container } = await mount(
      <StatTileGroup label="Filter sources">
        <StatTile
          label="Failing"
          value="2"
          description="since yesterday"
          trend={<span>+1</span>}
          onPressedChange={noop}
          aria-describedby="why"
        />
      </StatTileGroup>,
    );
    const button = container.querySelector("button")!;
    const ids = button.getAttribute("aria-describedby")!.split(" ");
    // The caller's description first, then the tile's own line.
    expect(ids[0]).toBe("why");
    const line = document.getElementById(ids[1]!)!;
    expect(line.textContent).toBe("+1since yesterday");
    expect(button.contains(line)).toBe(true);
    // Out of the name (read once, as the description), out of sight on
    // a phone, laid out one line: label, figure, check.
    expect(line.getAttribute("aria-hidden")).toBe("true");
    expect(line.className).toContain("tile-compact:sr-only");
    expect(button.className).toContain("tile-compact:min-h-11");
    expect(button.className).toContain("tile-compact:flex-row");
  });
});

describe("StatTileGroup", () => {
  it("is a group named by its label, laid out as the summary grid", () => {
    const html = renderToStaticMarkup(
      <StatTileGroup label="Filter sources" data-testid="tiles">
        <StatTile label="Sources" value="12" />
      </StatTileGroup>,
    );
    expect(html).toMatch(/^<div[^>]*role="group"/);
    expect(html).toContain('aria-label="Filter sources"');
    expect(html).toContain('data-slot="stat-tile-group"');
    expect(html).toContain('data-testid="tiles"');
    expect(html).toMatch(/class="[^"]*\bgrid\b/);
  });
});
