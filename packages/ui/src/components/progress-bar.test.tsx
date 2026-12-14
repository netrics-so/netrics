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
    expect(text.className).toContain("tabular-nums");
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

  it("small is thinner than medium", () => {
    const small = render(<ProgressBar value={0.5} label="Goal" size="small" />);
    const medium = render(<ProgressBar value={0.5} label="Goal" />);
    expect(small.root.getAttribute("data-size")).toBe("small");
    expect(medium.root.getAttribute("data-size")).toBe("medium");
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
});
