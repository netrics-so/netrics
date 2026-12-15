// @vitest-environment jsdom
import { act } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { cleanup, click, mount } from "../test/dom";

import { StatTile, StatTileGroup } from "./stat-tile";

afterEach(cleanup);

const noop = () => {};

/**
 * The markup of StatTile before it could be a toggle (Task 9), with the
 * compact classes a group on a phone switches on (#1187), and its
 * label's text in a Truncate that wraps between words (#1192 fix round 1).
 */
const BEFORE_FULL =
  '<dl data-slot="stat-tile" class="m-0 flex min-w-0 flex-col rounded-card bg-background px-[18px] py-4 tile-compact:min-h-11 tile-compact:flex-row tile-compact:items-center tile-compact:gap-2 tile-compact:rounded-control tile-compact:px-2.5 tile-compact:py-1.5" data-testid="tile" aria-describedby="why" id="rev"><dt class="flex min-w-0 items-baseline text-[13px] text-ink-muted tile-compact:flex-1 tile-compact:items-center tile-compact:leading-4"><span aria-hidden="true" data-slot="stat-tile-mark" class="me-1.5 hidden size-3.5 shrink-0 items-center justify-center tile-compact:flex"></span><span data-slot="truncate" class="block min-w-0 overflow-hidden text-ellipsis [overflow-wrap:break-word] [hyphenate-limit-chars:8_4_4] [white-space:var(--truncate-wrap,nowrap)] [contain:var(--truncate-contain,none)] flex-1 [--truncate-wrap:normal] hyphens-manual tile-compact:[overflow-wrap:normal]">Revenue</span></dt><dd class="m-0 mt-1.5 min-w-0 text-[26px] leading-8 font-semibold tracking-[-0.02em] text-ink tabular-nums tile-compact:mt-0 tile-compact:max-w-[40%] tile-compact:shrink-0 tile-compact:text-base tile-compact:leading-5 tile-compact:tracking-normal"><span data-slot="truncate" class="block min-w-0 overflow-hidden text-ellipsis [overflow-wrap:break-word] [hyphenate-limit-chars:8_4_4] hyphens-auto [white-space:var(--truncate-wrap,nowrap)] [contain:var(--truncate-contain,none)]">€12,480</span></dd><dd class="m-0 mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted tile-compact:sr-only"><span>+12%</span><span>last 30 days</span></dd></dl>';
const BEFORE_BARE =
  '<dl data-slot="stat-tile" class="m-0 flex min-w-0 flex-col rounded-card bg-background px-[18px] py-4 tile-compact:min-h-11 tile-compact:flex-row tile-compact:items-center tile-compact:gap-2 tile-compact:rounded-control tile-compact:px-2.5 tile-compact:py-1.5"><dt class="flex min-w-0 items-baseline text-[13px] text-ink-muted tile-compact:flex-1 tile-compact:items-center tile-compact:leading-4"><span aria-hidden="true" data-slot="stat-tile-mark" class="me-1.5 hidden size-3.5 shrink-0 items-center justify-center tile-compact:flex"></span><span data-slot="truncate" class="block min-w-0 overflow-hidden text-ellipsis [overflow-wrap:break-word] [hyphenate-limit-chars:8_4_4] [white-space:var(--truncate-wrap,nowrap)] [contain:var(--truncate-contain,none)] flex-1 [--truncate-wrap:normal] hyphens-manual tile-compact:[overflow-wrap:normal]">Sources</span></dt><dd class="m-0 mt-1.5 min-w-0 text-[26px] leading-8 font-semibold tracking-[-0.02em] text-ink tabular-nums tile-compact:mt-0 tile-compact:max-w-[40%] tile-compact:shrink-0 tile-compact:text-base tile-compact:leading-5 tile-compact:tracking-normal"><span data-slot="truncate" class="block min-w-0 overflow-hidden text-ellipsis [overflow-wrap:break-word] [hyphenate-limit-chars:8_4_4] hyphens-auto [white-space:var(--truncate-wrap,nowrap)] [contain:var(--truncate-contain,none)]">12</span></dd></dl>';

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
    // Pressed is not colour alone: a check mark shows it too.
    expect(
      pressed.querySelector('[data-slot="stat-tile-check"]'),
    ).not.toBeNull();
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

describe("StatTile pressed look (fix round 1)", () => {
  const classes = (pressed: boolean) => {
    const html = renderToStaticMarkup(
      <StatTile
        label="Failing"
        value="2"
        pressed={pressed}
        onPressedChange={() => {}}
      />,
    );
    return html.match(/^<button[^>]*class="([^"]*)"/)![1]!.split(" ");
  };

  it("pressed is the selected surface, a 1.5 px ink line, ink text and a check, never a 2 px ring like focus", () => {
    const on = classes(true);
    expect(on).toContain("bg-selected");
    expect(on).toContain("ring-[1.5px]");
    expect(on.filter((c) => /^ring-2$|^ring-accent$/.test(c))).toEqual([]);
    // Focus stays the only 2 px outline, pressed or not.
    expect(on).toContain("focus-visible:focus-ring");
    const off = classes(false);
    expect(off).not.toContain("bg-selected");
    expect(off.filter((c) => /^ring-/.test(c))).toEqual([]);
    const html = renderToStaticMarkup(
      <StatTile label="Failing" value="2" pressed onPressedChange={() => {}} />,
    );
    // The label turns ink (from muted) and the check does not use the accent.
    expect(html).toMatch(
      /<span class="[^"]*\btext-ink\b[^"]*"><span[^>]*data-slot="stat-tile-mark"/,
    );
    expect(html).toMatch(
      /<svg(?=[^>]*data-slot="stat-tile-check")(?=[^>]*class="[^"]*\btext-ink\b)/,
    );
    expect(html).not.toContain("text-accent");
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

describe("StatTile pressed look (#1192)", () => {
  it("a pressed tile has the selected surface and aria-pressed, an unpressed one neither", () => {
    const tile = (pressed: boolean) =>
      renderToStaticMarkup(
        <StatTile
          label="Failing"
          value="2"
          pressed={pressed}
          onPressedChange={() => {}}
        />,
      );
    const on = tile(true);
    const onClasses = on.match(/^<button[^>]*class="([^"]*)"/)![1]!.split(" ");
    expect(on).toMatch(/^<button[^>]*aria-pressed="true"/);
    expect(onClasses).toEqual(
      expect.arrayContaining([
        "bg-selected",
        "ring-[1.5px]",
        "ring-selected-line",
        "ring-inset",
      ]),
    );
    // The label in ink; the check mark beside it, drawn.
    expect(on).toMatch(
      /<span class="[^"]*\btext-ink\b[^"]*"><span[^>]*data-slot="stat-tile-mark"/,
    );
    expect(on).toMatch(
      /<svg(?=[^>]*data-slot="stat-tile-check")(?![^>]*\binvisible\b)/,
    );
    const off = tile(false);
    const offClasses = off
      .match(/^<button[^>]*class="([^"]*)"/)![1]!
      .split(" ");
    expect(off).toMatch(/^<button[^>]*aria-pressed="false"/);
    expect(offClasses).not.toContain("bg-selected");
    expect(offClasses.filter((c) => /^ring-/.test(c))).toEqual([]);
    // Toggling moves nothing: the label keeps its weight in both
    // states, and the check keeps its place, not drawn (#1192 fix round 1).
    for (const html of [on, off])
      expect(html).not.toMatch(
        /<span class="[^"]*\bfont-semibold\b[^"]*"><span[^>]*data-slot="stat-tile-mark"/,
      );
    expect(off).toMatch(
      /<svg(?=[^>]*data-slot="stat-tile-check")(?=[^>]*\binvisible\b)/,
    );
    // A compact tile's mark before the label: the check while pressed,
    // an empty place of the same size while not.
    const mark = (html: string) =>
      /<span[^>]*data-slot="stat-tile-mark"[^>]*>(.*?)<\/span>/.exec(html)![1];
    expect(mark(on)).toMatch(/^<svg/);
    expect(mark(off)).toBe("");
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
    // Two tiles per row below 720 px.
    expect(filters.className.split(" ")).toContain("grid-cols-2");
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
    expect(stacked.className.split(" ")).not.toContain("grid-cols-2");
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
    expect(compact.className.split(" ")).toContain("grid-cols-2");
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
