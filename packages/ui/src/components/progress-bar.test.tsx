// @vitest-environment jsdom
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ProgressBar } from "./progress-bar";

/** The progress bar's root, parsed. */
function render(ui: ReactElement) {
  const html = renderToStaticMarkup(ui);
  const doc = new DOMParser().parseFromString(html, "text/html");
  const root = doc.querySelector<HTMLElement>('[data-slot="progress-bar"]')!;
  const fill = doc.querySelector<HTMLElement>(
    '[data-slot="progress-bar-fill"]',
  );
  return { html, root, fill };
}

describe("ProgressBar", () => {
  it("0.37 is aria-valuenow 37 and a 37 % fill", () => {
    const { root, fill } = render(
      <ProgressBar value={0.37} label="Sales goal" valueText="37 %" />,
    );
    expect(root.getAttribute("role")).toBe("progressbar");
    expect(root.getAttribute("aria-label")).toBe("Sales goal");
    expect(root.getAttribute("aria-valuemin")).toBe("0");
    expect(root.getAttribute("aria-valuemax")).toBe("100");
    expect(root.getAttribute("aria-valuenow")).toBe("37");
    expect(fill!.style.width).toBe("37%");
  });

  it("1.4 is a full fill and aria-valuenow 100", () => {
    const { root, fill } = render(<ProgressBar value={1.4} label="Goal" />);
    expect(root.getAttribute("aria-valuenow")).toBe("100");
    expect(fill!.style.width).toBe("100%");
  });

  it("-0.2 is an empty fill and aria-valuenow 0", () => {
    const { root, fill } = render(<ProgressBar value={-0.2} label="Goal" />);
    expect(root.getAttribute("aria-valuenow")).toBe("0");
    expect(fill!.style.width).toBe("0%");
  });

  it("never says 100 before the value is reached", () => {
    const { root } = render(<ProgressBar value={0.999} label="Goal" />);
    expect(root.getAttribute("aria-valuenow")).toBe("99");
    // 0.29 * 100 is 28.999…: still 29.
    const { root: other } = render(<ProgressBar value={0.29} label="Goal" />);
    expect(other.getAttribute("aria-valuenow")).toBe("29");
  });

  it("null has no aria-valuenow and the unknown look", () => {
    const { root, fill } = render(
      <ProgressBar value={null} label="Goal" valueText="No data" />,
    );
    expect(root.hasAttribute("aria-valuenow")).toBe(false);
    expect(root.getAttribute("data-unknown")).toBe("");
    expect(fill).toBeNull();
    expect(root.getAttribute("aria-valuetext")).toBe("No data");
  });

  it("shows the value text beside the bar, tabular, and reads it as the value", () => {
    const { root } = render(
      <ProgressBar
        value={0.83}
        label="Sales goal"
        valueText="8,300 of 10,000 €"
      />,
    );
    expect(root.getAttribute("aria-valuetext")).toBe("8,300 of 10,000 €");
    const text = root.querySelector('[data-slot="progress-bar-value"]')!;
    expect(text.textContent).toBe("8,300 of 10,000 €");
    expect(
      root.querySelector('[data-slot="progress-bar-grid"]')!.className,
    ).toContain("tabular-nums");
  });

  it("tone ok fills with --ok and marks it with a tick, not colour alone", () => {
    const { root, fill } = render(
      <ProgressBar value={1} label="Goal" tone="ok" valueText="100 %" />,
    );
    expect(root.getAttribute("data-tone")).toBe("ok");
    expect(fill!.className).toContain("bg-ok");
    expect(
      root.querySelector('[data-slot="progress-bar-value"] svg'),
    ).not.toBeNull();
    const plain = render(<ProgressBar value={1} label="Goal" />);
    expect(plain.fill!.className).toContain("bg-accent");
  });

  it("animates the fill only on the motion tokens", () => {
    const { fill } = render(<ProgressBar value={0.5} label="Goal" />);
    expect(fill!.className).toContain("duration-slow");
    expect(fill!.className).toContain("ease-standard");
  });

  it("small is thinner than the default", () => {
    const small = render(<ProgressBar value={0.5} label="Goal" size="small" />);
    const medium = render(<ProgressBar value={0.5} label="Goal" />);
    expect(small.root.getAttribute("data-size")).toBe("small");
    expect(medium.root.getAttribute("data-size")).toBe("default");
  });

  it("passes native attributes to its root", () => {
    const { root } = render(
      <ProgressBar
        value={0.5}
        label="Goal"
        id="goal-1"
        data-testid="goal-progress"
        aria-describedby="goal-note"
      />,
    );
    expect(root.id).toBe("goal-1");
    expect(root.getAttribute("data-testid")).toBe("goal-progress");
    expect(root.getAttribute("aria-describedby")).toBe("goal-note");
  });

  describe("one layout for a column: every track the same length and place", () => {
    const cases = {
      percent: <ProgressBar value={0} label="Goal" valueText="0 %" />,
      tick: (
        <ProgressBar value={1.4} label="Goal" tone="ok" valueText="140 %" />
      ),
      long: <ProgressBar value={null} label="Goal" valueText="Keine Daten" />,
      none: <ProgressBar value={0.5} label="Goal" />,
    };
    const parts = (ui: ReactElement) => {
      const { root } = render(ui);
      const q = (slot: string) =>
        root.querySelector<HTMLElement>(`[data-slot="${slot}"]`);
      return {
        root,
        grid: q("progress-bar-grid")!,
        track: q("progress-bar-track")!,
        value: q("progress-bar-value"),
      };
    };

    it("a container inside the bar decides the layout, so a column decides once for all its rows", () => {
      for (const ui of Object.values(cases)) {
        const { root, grid } = parts(ui);
        // Not the root: a container has no width of its own (inline-size
        // containment), and the root must have one.
        expect(root.className).not.toMatch(/(^|\s)@container(\s|$)/);
        expect(grid.parentElement!.className).toMatch(/(^|\s)@container(\s|$)/);
      }
    });

    it("has a width of its own for a shrink-to-fit place (a DataTable content column): 12 rem preferred, 1 rem least", () => {
      const { root } = parts(cases.percent);
      const size = root.querySelector<HTMLElement>(
        '[data-slot="progress-bar-size"]',
      )!;
      expect(size.getAttribute("aria-hidden")).toBe("true");
      // Invisible and no height: it only gives the bar its widths.
      expect(size.className).toMatch(/\bh-0\b/);
      expect(size.className).toContain("invisible");
      // Twelve 1 rem pieces with a break between each: as wide as 12 rem
      // when there is room (max-content), as narrow as 1 rem when not
      // (min-content), so a table column takes 12 rem and a phone's cell
      // can still be narrower.
      const pieces = size.querySelectorAll("span");
      expect(pieces).toHaveLength(12);
      for (const piece of pieces)
        expect(piece.className).toBe("inline-block w-4");
      expect(size.querySelectorAll("wbr")).toHaveLength(11);
      // The sizer and the container share the bar's one grid cell.
      expect(root.className).toMatch(/(^|\s)grid(\s|$)/);
      expect(size.className).toContain("col-start-1 row-start-1");
    });

    it("every case has the same grid and the same track: the slot's column is kept, also empty", () => {
      const all = Object.values(cases).map(parts);
      for (const { grid, track } of all) {
        expect(grid.className).toBe(all[0]!.grid.className);
        // The same place and size; only the look differs (unknown: dashed).
        const layout = (el: HTMLElement) =>
          el.className
            .split(" ")
            .filter((c) => !/^(bg-|border)/.test(c))
            .join(" ");
        expect(layout(track)).toBe(layout(all[0]!.track));
      }
      // From 10 rem: the track and a slot of 7 figures and the tick's room.
      expect(all[0]!.grid.className).toContain(
        "@min-[10rem]:grid-cols-[minmax(0,1fr)_calc(7ch+1.125rem)]",
      );
      expect(all[0]!.track.className).toContain("col-start-1 row-start-1");
      expect(parts(cases.none).value).toBeNull();
    });

    it("a short text sits in the slot beside the track; narrower, on its own line under it, at the start", () => {
      for (const ui of [cases.percent, cases.tick]) {
        const { value, root } = parts(ui);
        expect(root.hasAttribute("data-long")).toBe(false);
        expect(value!.className).toContain("@min-[10rem]:col-start-2");
        expect(value!.className).toContain("@min-[10rem]:row-start-1");
        expect(value!.className).toContain("@min-[10rem]:justify-end");
        expect(value!.className).toContain("row-start-2 justify-start");
      }
    });

    it("a long text goes under the track in every width, ending with the slot; at the start when narrow", () => {
      const { value, root } = parts(cases.long);
      expect(root.getAttribute("data-long")).toBe("");
      expect(value!.className).toContain("row-start-2 justify-start");
      expect(value!.className).toContain("@min-[10rem]:col-span-2");
      expect(value!.className).toContain("@min-[10rem]:justify-end");
      expect(value!.className).not.toContain("@min-[10rem]:row-start-1");
    });

    it("the grid carries the slot's font, so its ch is the same for every text", () => {
      const { grid, value } = parts(cases.long);
      expect(grid.className).toContain("font-[560]");
      expect(grid.className).toContain("tabular-nums");
      expect(value!.className).not.toMatch(
        /(^|\s)(text-sm|text-\[13px\]|font-\[)/,
      );
    });
  });
});
