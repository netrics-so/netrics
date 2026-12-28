// @vitest-environment jsdom
import { useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { cleanup, click, mount, press, settle } from "../test/dom";

import { Field } from "./field";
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

describe("Select groups and load errors", () => {
  const THEMES = [
    { value: "light", label: "Light", group: "Built-in" },
    { value: "dark", label: "Dark", group: "Built-in" },
    { value: "brand", label: "Acme brand", group: "Custom" },
    { value: "night", label: "Night shift", group: "Custom" },
  ];
  const open = async () => {
    await click(
      document.querySelector<HTMLElement>('[data-slot="select-trigger"]')!,
    );
    await settle(20);
  };

  it("options with one group render under its label", async () => {
    await mount(
      <Select
        options={THEMES}
        value="brand"
        onValueChange={noop}
        aria-label="Theme"
      />,
    );
    await open();
    const groups = [
      ...document.querySelectorAll<HTMLElement>('[role="group"]'),
    ];
    expect(groups).toHaveLength(2);
    const named = groups.map((group) => {
      const label = document.getElementById(
        group.getAttribute("aria-labelledby")!,
      );
      const items = [...group.querySelectorAll('[role="option"]')].map(
        (item) => item.textContent,
      );
      return [label?.textContent, items];
    });
    expect(named).toEqual([
      ["Built-in", ["Light", "Dark"]],
      ["Custom", ["Acme brand", "Night shift"]],
    ]);
    // The labels are headings of the list, not options.
    expect(
      [...document.querySelectorAll('[role="option"]')].map(
        (o) => o.textContent,
      ),
    ).toEqual(["Light", "Dark", "Acme brand", "Night shift"]);
  });

  it("without groups the list renders as before: no group, no label", async () => {
    await mount(
      <Select
        options={OPTIONS}
        value="daily"
        onValueChange={noop}
        aria-label="Interval"
      />,
    );
    await open();
    expect(document.querySelector('[role="group"]')).toBeNull();
    expect(
      document.querySelector('[data-slot="select-group-label"]'),
    ).toBeNull();
  });

  it("loadError replaces the options with the message and Try again calls onRetry", async () => {
    let retries = 0;
    await mount(
      <Select
        options={THEMES}
        value="light"
        onValueChange={noop}
        aria-label="Theme"
        loadError={{
          label: "The themes could not be loaded.",
          retryLabel: "Try again",
          onRetry: () => (retries += 1),
        }}
      />,
    );
    // Closed, the trigger already says it: a mark, and the message as
    // its description.
    const closed = document.querySelector<HTMLElement>(
      '[data-slot="select-trigger"]',
    )!;
    expect(
      closed.querySelector('[data-slot="select-load-error-mark"]'),
    ).not.toBeNull();
    const described = closed
      .getAttribute("aria-describedby")!
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent);
    expect(described).toContain("The themes could not be loaded.");
    expect(closed.getAttribute("aria-haspopup")).toBe("dialog");
    await open();
    const popup = document.querySelector<HTMLElement>(
      '[data-slot="select-content"]',
    )!;
    expect(popup.querySelectorAll('[role="option"]')).toHaveLength(0);
    // No options: not a listbox but a dialog named by what failed, the
    // focus on its retry.
    expect(popup.getAttribute("role")).toBe("dialog");
    expect(
      document.getElementById(popup.getAttribute("aria-labelledby")!)
        ?.textContent,
    ).toBe("The themes could not be loaded.");
    const message = popup.querySelector('[data-slot="select-load-error"]')!;
    expect(message.textContent).toBe("The themes could not be loaded.");
    const retry = [...popup.querySelectorAll("button")].find(
      (b) => b.textContent === "Try again",
    )!;
    expect(retry).toBeTruthy();
    expect(document.activeElement).toBe(retry);
    await click(retry);
    expect(retries).toBe(1);
  });

  it("a retry that mends the read keeps the focus in the list: on the chosen option, not the page", async () => {
    function Retrying() {
      const [failed, setFailed] = useState(true);
      return (
        <Select
          options={THEMES}
          value="dark"
          onValueChange={noop}
          aria-label="Theme"
          {...(failed
            ? {
                loadError: {
                  label: "The themes could not be loaded.",
                  retryLabel: "Try again",
                  onRetry: () => setFailed(false),
                },
              }
            : {})}
        />
      );
    }
    await mount(<Retrying />);
    await open();
    const retry = document.querySelector<HTMLElement>(
      '[data-slot="select-retry"]',
    )!;
    expect(document.activeElement).toBe(retry);
    await click(retry);
    await settle(20);
    // The retry went with the failure: the options are there, and the
    // focus with them.
    expect(retry.isConnected).toBe(false);
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement?.textContent).toBe("Dark");
  });

  it("loadError without onRetry offers no retry", async () => {
    await mount(
      <Select
        options={[]}
        value={null}
        onValueChange={noop}
        aria-label="Theme"
        loadError={{ label: "You may not read the themes." }}
      />,
    );
    await open();
    const popup = document.querySelector<HTMLElement>(
      '[data-slot="select-content"]',
    )!;
    expect(popup.textContent).toContain("You may not read the themes.");
    expect(popup.querySelector("button")).toBeNull();
  });
});

describe("a controlled Select whose list follows its value", () => {
  // A saved choice the source lost is listed only while it is chosen
  // ("total (not in the table)"). Base UI, when the chosen entry leaves
  // the list, sets the value the Select was mounted with (reason "none");
  // a controlled Select's value is its caller's, so that is not heard.
  const listed = (lost: boolean) => [
    { value: "rows", label: "Rows" },
    ...(lost ? [{ value: "total", label: "total (not in the table)" }] : []),
    { value: "amount", label: "Amount" },
  ];
  const field = (heard: string[], value: string, lost: boolean) => (
    <Select
      aria-label="Field"
      value={value}
      options={listed(lost)}
      onValueChange={(next) => heard.push(next)}
    />
  );

  it("a list that drops the chosen entry while open sets nothing of its own", async () => {
    const heard: string[] = [];
    // Mounted on Amount, then the saved field is one the table lost.
    const view = await mount(field(heard, "amount", false));
    await view.rerender(field(heard, "total", true));
    await click(document.querySelector('[role="combobox"]')!);
    // Another value from outside (an Undo, the caller's own choice): the
    // lost entry leaves the list.
    await view.rerender(field(heard, "rows", false));
    await settle(20);
    expect(heard).toEqual([]);
    expect(
      document.querySelector('[data-slot="select-value"]')?.textContent,
    ).toBe("Rows");
  });

  it("a choice from the list is still heard, and so is type-ahead on the closed trigger", async () => {
    const heard: string[] = [];
    await mount(field(heard, "total", true));
    const trigger = document.querySelector<HTMLElement>('[role="combobox"]')!;
    await click(trigger);
    await click(document.querySelector('[role="option"]')!);
    expect(heard).toEqual(["rows"]);
    trigger.focus();
    await press("a", {}, trigger);
    await settle(20);
    expect(heard).toEqual(["rows", "amount"]);
  });

  it("only a type-ahead key arms it: not a shortcut such as Ctrl+Z", async () => {
    // A type-ahead key arms the trigger until a timer disarms it. A
    // shortcut on the focused trigger (the page's Undo) is no type-ahead:
    // Base UI ignores it, and so must the trigger, scheduling nothing.
    await mount(field([], "total", true));
    const trigger = document.querySelector<HTMLElement>('[role="combobox"]')!;
    trigger.focus();
    const spy = vi.spyOn(globalThis, "setTimeout");
    try {
      for (const init of [
        { key: "z", ctrlKey: true },
        { key: "z", metaKey: true },
        { key: "z", altKey: true },
        { key: "Z", ctrlKey: true, shiftKey: true },
      ]) {
        spy.mockClear();
        trigger.dispatchEvent(
          new KeyboardEvent("keydown", { ...init, bubbles: true }),
        );
        expect(spy, JSON.stringify(init)).not.toHaveBeenCalled();
      }
    } finally {
      spy.mockRestore();
    }
  });
});

describe("Select in a Field", () => {
  it("a click on the label focuses the trigger and leaves the popup shut, as a native select", async () => {
    await mount(
      <Field label="Interval">
        <Select options={OPTIONS} defaultValue="daily" />
      </Field>,
    );
    const trigger = document.querySelector<HTMLElement>(
      '[data-slot="select-trigger"]',
    )!;
    await click(document.querySelector("label")!);
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(
      document.querySelector('[data-slot="select-content"][data-open]'),
    ).toBeNull();
    expect(document.activeElement).toBe(trigger);
    // The trigger itself still opens it.
    await click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
  });
});
