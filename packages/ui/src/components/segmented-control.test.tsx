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
});
