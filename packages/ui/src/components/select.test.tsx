// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";

import { cleanup, click, mount, press, settle } from "../test/dom";

import { Select } from "./select";

afterEach(cleanup);

const OPTIONS = [
  { value: "hourly", label: "Hourly" },
  { value: "daily", label: "Daily" },
];

const noop = () => {};

describe("Select", () => {
  it("shows the chosen option's label on a 44 px trigger", () => {
    const html = renderToStaticMarkup(
      <Select options={OPTIONS} value="daily" onValueChange={noop} />,
    );
    const trigger = html.match(
      /<button[^>]*data-slot="select-trigger"[^>]*>/,
    )?.[0];
    expect(trigger).toBeTruthy();
    expect(trigger).toMatch(/class="[^"]*\bh-11\b/);
    expect(trigger).toMatch(/class="[^"]*\brounded-control\b/);
    expect(html).toMatch(/data-slot="select-value"[^>]*>Daily</);
    // Closed: the options are not rendered.
    expect(html).not.toContain("Hourly");
  });

  it("shows the placeholder when nothing is chosen", () => {
    const html = renderToStaticMarkup(
      <Select
        options={OPTIONS}
        value={null}
        onValueChange={noop}
        placeholder="Choose an interval"
      />,
    );
    expect(html).toMatch(/data-placeholder[^>]*>Choose an interval</);
  });

  it("can be disabled", () => {
    const html = renderToStaticMarkup(
      <Select options={OPTIONS} value="daily" onValueChange={noop} disabled />,
    );
    const trigger =
      html.match(/<button[^>]*data-slot="select-trigger"[^>]*>/)?.[0] ?? "";
    expect(trigger).toContain(' disabled=""');
  });

  it("puts id, description and invalid state on the trigger", () => {
    const html = renderToStaticMarkup(
      <Select
        options={OPTIONS}
        value="daily"
        onValueChange={noop}
        id="interval"
        aria-describedby="interval-description"
        aria-invalid
      />,
    );
    const trigger =
      html.match(/<button[^>]*data-slot="select-trigger"[^>]*>/)?.[0] ?? "";
    expect(trigger).toContain('id="interval"');
    expect(trigger).toContain('aria-describedby="interval-description"');
    expect(trigger).toContain('aria-invalid="true"');
  });

  it("is read-only: legible, marked, no chevron to open", () => {
    const html = renderToStaticMarkup(
      <Select options={OPTIONS} value="daily" onValueChange={noop} readOnly />,
    );
    const trigger =
      html.match(/<button[^>]*data-slot="select-trigger"[^>]*>/)?.[0] ?? "";
    expect(trigger).toContain('aria-readonly="true"');
    expect(trigger).toContain("data-readonly");
    expect(trigger).not.toContain('disabled=""');
    expect(html).toContain("in-data-readonly:hidden");
  });

  it("looks editable unless read-only: a button always matches :read-only", () => {
    // The trigger is a <button>, which CSS treats as :read-only whatever
    // its state; only data-readonly (Base UI's readOnly) may give it the
    // read-only ground.
    const html = renderToStaticMarkup(
      <Select options={OPTIONS} value="daily" onValueChange={noop} />,
    );
    const trigger =
      html.match(/<button[^>]*data-slot="select-trigger"[^>]*>/)?.[0] ?? "";
    const classes = /class="([^"]*)"/.exec(trigger)?.[1]?.split(/\s+/) ?? [];
    expect(classes.length).toBeGreaterThan(0);
    expect(classes.filter((c) => /^read-only:/.test(c))).toEqual([]);
    expect(classes).toContain("data-readonly:bg-subtle");
  });

  it("works uncontrolled in a form: the hidden input has name and value", () => {
    const html = renderToStaticMarkup(
      <Select options={OPTIONS} defaultValue="hourly" name="interval" />,
    );
    expect(html).toMatch(/<input[^>]*name="interval"[^>]*value="hourly"/);
    expect(html).toMatch(/data-slot="select-value"[^>]*>Hourly</);
  });

  it("read-only: a click or a key does not open the popup; it stays focusable", async () => {
    await mount(
      <Select
        options={OPTIONS}
        value="daily"
        onValueChange={noop}
        readOnly
        aria-label="Interval"
      />,
    );
    const trigger = document.querySelector<HTMLElement>(
      '[data-slot="select-trigger"]',
    )!;
    trigger.focus();
    expect(document.activeElement).toBe(trigger);
    await click(trigger);
    for (const key of ["Enter", " ", "ArrowDown", "ArrowUp", "h"])
      await press(key, {}, trigger);
    await settle(20);
    // Base UI mounts the popup closed once the trigger has the focus
    // (for type-ahead); it never opens.
    expect(
      document.querySelector('[data-slot="select-content"][data-open]'),
    ).toBeNull();
    expect(
      document.querySelector('[data-slot="select-content"]:not([data-closed])'),
    ).toBeNull();
    expect(trigger.getAttribute("aria-expanded")).not.toBe("true");
    expect(trigger.getAttribute("aria-readonly")).toBe("true");
    // The value is the trigger's text, read with its name.
    expect(trigger.textContent).toContain("Daily");
  });

  it("options are 44 px touch targets on phones", async () => {
    await mount(
      <Select
        options={OPTIONS}
        value="daily"
        onValueChange={noop}
        aria-label="Interval"
      />,
    );
    await click(
      document.querySelector<HTMLElement>('[data-slot="select-trigger"]')!,
    );
    await settle(20);
    const items = [
      ...document.querySelectorAll<HTMLElement>('[data-slot="select-item"]'),
    ];
    expect(items).toHaveLength(OPTIONS.length);
    for (const item of items)
      expect(item.className.split(/\s+/)).toContain("max-phone:min-h-11");
  });
});
