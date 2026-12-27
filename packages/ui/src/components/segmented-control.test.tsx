// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";

import { cleanup, keyboardFocus, mount, waitFor } from "../test/dom";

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

  it("name: a short visible label with a fuller accessible name", () => {
    const html = renderToStaticMarkup(
      <SegmentedControl
        label="Lowest rating"
        options={[
          { value: "1", label: "1", name: "1 star and up" },
          { value: "2", label: "2", name: "2 stars and up" },
        ]}
        value="1"
        onValueChange={noop}
      />,
    );
    expect(html).toMatch(/aria-label="2 stars and up"/);
    expect(html).toMatch(/>2<\/span>/);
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

  it("the chosen segment is the system's selected item in forced colours", () => {
    const html = renderToStaticMarkup(
      <SegmentedControl
        label="Sync interval"
        options={OPTIONS}
        value="daily"
        onValueChange={noop}
      />,
    );
    const segment = html.match(/<[a-z]+[^>]*data-slot="segment"[^>]*>/)![0];
    const classes = segment.match(/class="([^"]*)"/)![1]!.split(/\s+/);
    for (const name of [
      "forced-colors:data-checked:[forced-color-adjust:none]",
      "forced-colors:data-checked:bg-system-selected",
      "forced-colors:data-checked:text-system-on-selected",
      "forced-colors:data-checked:focus-visible:outline-system-outline",
    ])
      expect(classes).toContain(name);
  });

  it("segments are 44 px touch targets on phones, 34 px from the phone breakpoint up (#1178)", () => {
    const html = renderToStaticMarkup(
      <SegmentedControl
        label="Sync interval"
        options={OPTIONS}
        value="daily"
        onValueChange={noop}
      />,
    );
    const segments = [
      ...html.matchAll(/<[a-z]+[^>]*data-slot="segment"[^>]*>/g),
    ].map((m) => m[0]);
    expect(segments).toHaveLength(3);
    for (const segment of segments) {
      const classes = segment.match(/class="([^"]*)"/)?.[1]?.split(/\s+/);
      expect(classes).toContain("max-phone:min-h-11");
      expect(classes).toContain("min-h-[34px]");
      // A short label ("3", an icon) is still 44 px wide on a phone.
      expect(classes).toContain("max-phone:min-w-11");
      // No other height that could undercut the touch target.
      expect(classes?.filter((c) => /(^|:)(min-)?h-/.test(c))).toEqual([
        "min-h-[34px]",
        "max-phone:min-h-11",
      ]);
    }
  });

  it("marks an error in another language with lang, as Field", () => {
    const html = renderToStaticMarkup(
      <SegmentedControl
        label="Zugriff"
        options={OPTIONS}
        value="hourly"
        onValueChange={noop}
        error="vendor not found"
        errorLang="en"
      />,
    );
    expect(html).toMatch(/<span[^>]*lang="en"[^>]*>vendor not found<\/span>/);
  });

  it("checks nothing while the value is null (the shared choice contract)", () => {
    const html = renderToStaticMarkup(
      <SegmentedControl
        label="Zugriff"
        options={OPTIONS}
        value={null}
        onValueChange={noop}
      />,
    );
    expect(html).not.toContain('aria-checked="true"');
    const both = (
      // @ts-expect-error: controlled and uncontrolled at once
      <SegmentedControl
        label="Zugriff"
        options={OPTIONS}
        value="hourly"
        defaultValue="hourly"
        onValueChange={noop}
      />
    );
    expect(both).toBeTruthy();
  });
});

describe("SegmentedControl width and icon segments", () => {
  afterEach(cleanup);

  const ALIGN = [
    {
      value: "start",
      label: "Align left",
      icon: "chevron-left" as const,
      labelHidden: true,
    },
    {
      value: "center",
      label: "Align centre",
      icon: "menu" as const,
      labelHidden: true,
    },
    {
      value: "end",
      label: "Align right",
      icon: "chevron-right" as const,
      labelHidden: true,
    },
  ];

  const classesOf = (html: string, slot: string) =>
    html
      .match(new RegExp(`<[a-z]+[^>]*data-slot="${slot}"[^>]*>`))?.[0]
      ?.match(/class="([^"]*)"/)?.[1]
      ?.split(/\s+/) ?? [];

  it("width full below 720 px: the field and its track take the whole width, segments share it", () => {
    const full = renderToStaticMarkup(
      <SegmentedControl
        label="View"
        options={OPTIONS}
        value="daily"
        onValueChange={noop}
        width="full"
      />,
    );
    expect(classesOf(full, "segmented-field")).toEqual(
      expect.arrayContaining([
        "max-phone:self-stretch",
        "max-phone:items-stretch",
      ]),
    );
    expect(classesOf(full, "segmented-control")).toEqual(
      expect.arrayContaining(["max-phone:grid", "max-phone:w-full"]),
    );
    // From the phone breakpoint up it keeps its own width, as "auto".
    expect(classesOf(full, "segmented-control")).toContain("inline-grid");
    const auto = renderToStaticMarkup(
      <SegmentedControl
        label="View"
        options={OPTIONS}
        value="daily"
        onValueChange={noop}
      />,
    );
    expect(classesOf(auto, "segmented-control")).not.toContain(
      "max-phone:w-full",
    );
    expect(classesOf(auto, "segmented-field")).not.toContain(
      "max-phone:self-stretch",
    );
  });

  it("an icon segment with labelHidden is named by its label and shows it as a tooltip", async () => {
    await mount(
      <SegmentedControl
        label="Align"
        options={ALIGN}
        value="center"
        onValueChange={noop}
      />,
    );
    const radios = [
      ...document.querySelectorAll<HTMLElement>('[role="radio"]'),
    ];
    expect(radios.map((radio) => radio.getAttribute("aria-label"))).toEqual([
      "Align left",
      "Align centre",
      "Align right",
    ]);
    for (const radio of radios) {
      // The glyph only, hidden; no native title.
      expect(radio.querySelector("svg")?.getAttribute("aria-hidden")).toBe(
        "true",
      );
      expect(radio.textContent).toBe("");
      expect(radio.hasAttribute("title")).toBe(false);
    }
    await keyboardFocus(radios[1]!);
    await waitFor(
      () =>
        document.querySelector('[data-slot="tooltip-content"]')?.textContent ===
        "Align centre",
    );
  });

  it("an icon segment with its label shown keeps the label as its text", () => {
    const html = renderToStaticMarkup(
      <SegmentedControl
        label="View"
        options={[
          { value: "value", label: "Value", icon: "dashboard" },
          { value: "table", label: "Table", icon: "table" },
        ]}
        value="value"
        onValueChange={noop}
      />,
    );
    expect(html).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(html).toMatch(/<span class="[^"]*\btruncate\b[^"]*">Value<\/span>/);
    expect(html).not.toMatch(/role="radio"[^>]*aria-label=/);
  });
});
