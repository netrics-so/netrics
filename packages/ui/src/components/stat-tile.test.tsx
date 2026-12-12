// @vitest-environment jsdom
import { act } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { cleanup, click, mount } from "../test/dom";

import { StatTile, StatTileGroup } from "./stat-tile";

afterEach(cleanup);

/** The markup of StatTile before it could be a toggle (Task 9). */
const BEFORE_FULL =
  '<dl data-slot="stat-tile" class="m-0 flex min-w-0 flex-col rounded-card bg-background px-[18px] py-4" data-testid="tile" aria-describedby="why" id="rev"><dt class="text-[13px] break-words text-ink-muted">Revenue</dt><dd class="m-0 mt-1.5 min-w-0 text-[26px] leading-8 font-semibold tracking-[-0.02em] text-ink tabular-nums"><span data-slot="truncate" class="block min-w-0 overflow-hidden text-ellipsis [overflow-wrap:break-word] [hyphenate-limit-chars:8_4_4] hyphens-auto [white-space:var(--truncate-wrap,nowrap)] [contain:var(--truncate-contain,none)]">€12,480</span></dd><dd class="m-0 mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted"><span>+12%</span><span>last 30 days</span></dd></dl>';
const BEFORE_BARE =
  '<dl data-slot="stat-tile" class="m-0 flex min-w-0 flex-col rounded-card bg-background px-[18px] py-4"><dt class="text-[13px] break-words text-ink-muted">Sources</dt><dd class="m-0 mt-1.5 min-w-0 text-[26px] leading-8 font-semibold tracking-[-0.02em] text-ink tabular-nums"><span data-slot="truncate" class="block min-w-0 overflow-hidden text-ellipsis [overflow-wrap:break-word] [hyphenate-limit-chars:8_4_4] hyphens-auto [white-space:var(--truncate-wrap,nowrap)] [contain:var(--truncate-contain,none)]">12</span></dd></dl>';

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
    expect(html).toMatch(/<dt[^>]*>Revenue<\/dt>/);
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
    const cut = container.querySelector<HTMLElement>('[data-slot="truncate"]')!;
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

  it("wraps a long label instead of overflowing", () => {
    const html = renderToStaticMarkup(
      <StatTile label="Durchschnittlicher Bestellwert" value="1" />,
    );
    expect(html).toMatch(/<dt[^>]*class="[^"]*\bbreak-words\b/);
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
    expect(button.getAttribute("aria-describedby")).toBe("why");
    // Its name is the label, the value and the line under them.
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

  it("pressed is a fill, a 1 px ring, ink text and a check, never a 2 px ring like focus", () => {
    const on = classes(true);
    expect(on).toContain("bg-fill");
    expect(on).toContain("ring-1");
    expect(on.filter((c) => /^ring-2$|^ring-accent$/.test(c))).toEqual([]);
    // Focus stays the only 2 px outline, pressed or not.
    expect(on).toContain("focus-visible:focus-ring");
    const off = classes(false);
    expect(off).not.toContain("bg-fill");
    expect(off.filter((c) => /^ring-[12]$/.test(c))).toEqual([]);
    const html = renderToStaticMarkup(
      <StatTile label="Failing" value="2" pressed onPressedChange={() => {}} />,
    );
    // The label turns ink (from muted) and the check does not use the accent.
    expect(html).toMatch(/<span class="[^"]*\btext-ink\b[^"]*">Failing/);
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
