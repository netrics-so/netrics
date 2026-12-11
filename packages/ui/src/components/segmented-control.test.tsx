import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SegmentedControl } from "./segmented-control";

const noop = () => {};
const OPTIONS = [
  { value: "15m", label: "15 min" },
  { value: "hourly", label: "Hourly" },
  { value: "daily", label: "Daily" },
];

describe("SegmentedControl", () => {
  it("renders a radiogroup with one checked radio", () => {
    const html = renderToStaticMarkup(
      <SegmentedControl
        label="Sync interval"
        options={OPTIONS}
        value="hourly"
        onValueChange={noop}
      />,
    );
    expect(html).toContain('role="radiogroup"');
    const radios = [...html.matchAll(/<[a-z]+[^>]*role="radio"[^>]*>/g)].map(
      (m) => m[0],
    );
    expect(radios).toHaveLength(3);
    const checked = radios.filter((r) => r.includes('aria-checked="true"'));
    expect(checked).toHaveLength(1);
    expect(html).toMatch(
      /role="radio"[^>]*aria-checked="true"[^>]*>(<[^>]*>)*Hourly</,
    );
  });

  it("is named by its visible label", () => {
    const html = renderToStaticMarkup(
      <SegmentedControl
        label="Sync interval"
        options={OPTIONS}
        value="daily"
        onValueChange={noop}
      />,
    );
    const group = html.match(/<[a-z]+[^>]*role="radiogroup"[^>]*>/)?.[0] ?? "";
    const labelledBy = group.match(/aria-labelledby="([^"]*)"/)?.[1];
    expect(html).toMatch(new RegExp(`id="${labelledBy}"[^>]*>Sync interval<`));
  });

  it("labelHidden: still named by its label, which is visually hidden", () => {
    const html = renderToStaticMarkup(
      <SegmentedControl
        label="Edit as"
        labelHidden
        options={OPTIONS}
        value="daily"
        onValueChange={noop}
      />,
    );
    const group = html.match(/<[a-z]+[^>]*role="radiogroup"[^>]*>/)?.[0] ?? "";
    const labelledBy = group.match(/aria-labelledby="([^"]*)"/)?.[1];
    const label =
      html.match(new RegExp(`<div[^>]*id="${labelledBy}"[^>]*>`))?.[0] ?? "";
    expect(label).toMatch(/class="[^"]*\bsr-only\b/);
    expect(html).toMatch(new RegExp(`id="${labelledBy}"[^>]*>Edit as<`));
  });

  it("can be disabled", () => {
    const html = renderToStaticMarkup(
      <SegmentedControl
        label="Sync interval"
        options={OPTIONS}
        value="daily"
        onValueChange={noop}
        disabled
      />,
    );
    const radios = [...html.matchAll(/<[a-z]+[^>]*role="radio"[^>]*>/g)].map(
      (m) => m[0],
    );
    for (const radio of radios) expect(radio).toContain('aria-disabled="true"');
  });

  it("keeps labels on one line, cut with an ellipsis, full text in title", () => {
    const html = renderToStaticMarkup(
      <SegmentedControl
        label="Sync interval"
        options={OPTIONS}
        value="daily"
        onValueChange={noop}
      />,
    );
    const radios = [...html.matchAll(/<[a-z]+[^>]*role="radio"[^>]*>/g)].map(
      (m) => m[0],
    );
    expect(radios[0]).toContain('title="15 min"');
    expect(html).toMatch(/<span class="[^"]*\btruncate\b[^"]*">15 min<\/span>/);
    expect(html).not.toContain("wrap-anywhere");
    // Equal shares of the width.
    expect(html).toContain("auto-cols-[minmax(0,1fr)]");
  });

  it("is read-only, can disable one option, and works uncontrolled", () => {
    const html = renderToStaticMarkup(
      <SegmentedControl
        label="Sync interval"
        options={[...OPTIONS.slice(0, 2), { ...OPTIONS[2]!, disabled: true }]}
        defaultValue="hourly"
        name="interval"
        readOnly
      />,
    );
    const radios = [...html.matchAll(/<[a-z]+[^>]*role="radio"[^>]*>/g)].map(
      (m) => m[0],
    );
    expect(radios[0]).toContain("data-readonly");
    expect(radios[0]).not.toContain("aria-disabled");
    expect(radios[2]).toContain('aria-disabled="true"');
    expect(html).toMatch(
      /<input[^>]*name="interval"[^>]*checked=""[^>]*value="hourly"/,
    );
  });

  it("links the description, or the error instead", () => {
    const html = renderToStaticMarkup(
      <SegmentedControl
        label="Sync interval"
        options={OPTIONS}
        value="daily"
        onValueChange={noop}
        error="Pick an interval."
      />,
    );
    const group = html.match(/<[a-z]+[^>]*role="radiogroup"[^>]*>/)?.[0] ?? "";
    expect(group).toContain('aria-invalid="true"');
    const id = group.match(/aria-describedby="([^"]*)"/)?.[1];
    expect(html).toMatch(new RegExp(`id="${id}"[^>]*aria-live="polite"`));
    expect(html).toContain("Pick an interval.");
  });
});
