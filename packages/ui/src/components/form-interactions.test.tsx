// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { cleanup, click, mount, press } from "../test/dom";

import { RadioGroup } from "./radio-group";
import { SegmentedControl } from "./segmented-control";
import { Switch } from "./switch";
import { Textarea } from "./textarea";

/*
 * The form controls' behaviour in a DOM, at the unit level: what a click,
 * a key and a form see. Their markup and states are in each component's
 * own test file.
 */

afterEach(cleanup);

const radios = () => [
  ...document.querySelectorAll<HTMLElement>('[role="radio"]'),
];
/** The chosen option's name (its label or its own text). */
const checked = () => {
  const radio = radios().find(
    (candidate) => candidate.getAttribute("aria-checked") === "true",
  );
  const labelledBy = radio?.getAttribute("aria-labelledby");
  return labelledBy
    ? document.getElementById(labelledBy.split(" ")[0]!)?.textContent
    : radio?.textContent;
};

/** What a form would send. */
const sent = (form: HTMLFormElement) => [...new FormData(form).entries()];

describe("Switch", () => {
  it("toggles on a click anywhere on its row and on Space, and submits on while on", async () => {
    const onCheckedChange = vi.fn();
    const { container } = await mount(
      <form>
        <Switch
          label="Sync every hour"
          description="Off: once a day."
          name="hourly"
          onCheckedChange={onCheckedChange}
        />
      </form>,
    );
    const form = container.querySelector("form")!;
    const control = container.querySelector<HTMLElement>('[role="switch"]')!;
    expect(sent(form)).toEqual([]);
    // The description is part of the row: a click on it toggles.
    await click(
      container.querySelector(
        '[data-slot="switch-field"] span span:nth-child(2)',
      )!,
    );
    expect(control.getAttribute("aria-checked")).toBe("true");
    expect(onCheckedChange).toHaveBeenLastCalledWith(true);
    expect(sent(form)).toEqual([["hourly", "on"]]);
    await act(async () => control.focus());
    await press(" ");
    await click(control);
    expect(onCheckedChange).toHaveBeenCalledTimes(2);
    expect(control.getAttribute("aria-checked")).toBe("false");
    expect(sent(form)).toEqual([]);
  });

  it("read-only: focusable, but a click changes nothing", async () => {
    const onCheckedChange = vi.fn();
    const { container } = await mount(
      <Switch
        label="Sync every hour"
        defaultChecked
        readOnly
        onCheckedChange={onCheckedChange}
      />,
    );
    const control = container.querySelector<HTMLElement>('[role="switch"]')!;
    await click(control);
    expect(onCheckedChange).not.toHaveBeenCalled();
    expect(control.getAttribute("aria-checked")).toBe("true");
    await act(async () => control.focus());
    expect(document.activeElement).toBe(control);
  });
});

describe("RadioGroup", () => {
  const options = [
    { value: "hourly", label: "Hourly" },
    { value: "daily", label: "Daily" },
    { value: "weekly", label: "Weekly" },
  ];

  it("chooses on a click on an option's label and moves the choice with the arrow keys", async () => {
    const onValueChange = vi.fn();
    const { container } = await mount(
      <form>
        <RadioGroup
          label="Sync"
          options={options}
          defaultValue="hourly"
          name="sync"
          onValueChange={onValueChange}
        />
      </form>,
    );
    const form = container.querySelector("form")!;
    expect(sent(form)).toEqual([["sync", "hourly"]]);
    const weekly = [...container.querySelectorAll("label")].find((label) =>
      label.textContent?.includes("Weekly"),
    )!;
    await click(weekly);
    expect(checked()).toContain("Weekly");
    expect(onValueChange).toHaveBeenLastCalledWith("weekly");
    await act(async () => radios()[2]!.focus());
    await press("ArrowUp");
    expect(checked()).toContain("Daily");
    expect(onValueChange).toHaveBeenLastCalledWith("daily");
    expect(sent(form)).toEqual([["sync", "daily"]]);
  });

  it("read-only: the choice stays", async () => {
    const onValueChange = vi.fn();
    await mount(
      <RadioGroup
        label="Sync"
        options={options}
        defaultValue="hourly"
        readOnly
        onValueChange={onValueChange}
      />,
    );
    await click(radios()[1]!);
    expect(onValueChange).not.toHaveBeenCalled();
    expect(checked()).toContain("Hourly");
  });
});

describe("SegmentedControl", () => {
  const options = [
    { value: "visual", label: "Visual" },
    { value: "formula", label: "Formula" },
  ];

  it("chooses on a click and with the arrow keys, and submits the choice", async () => {
    const onValueChange = vi.fn();
    const { container } = await mount(
      <form>
        <SegmentedControl
          label="Edit as"
          options={options}
          defaultValue="visual"
          name="mode"
          onValueChange={onValueChange}
        />
      </form>,
    );
    const form = container.querySelector("form")!;
    await click(radios()[1]!);
    expect(checked()).toBe("Formula");
    expect(onValueChange).toHaveBeenLastCalledWith("formula");
    expect(sent(form)).toEqual([["mode", "formula"]]);
    await act(async () => radios()[1]!.focus());
    await press("ArrowLeft");
    expect(checked()).toBe("Visual");
    expect(onValueChange).toHaveBeenLastCalledWith("visual");
  });

  it("a disabled segment is not chosen", async () => {
    const onValueChange = vi.fn();
    await mount(
      <SegmentedControl
        label="Edit as"
        options={[options[0]!, { ...options[1]!, disabled: true }]}
        defaultValue="visual"
        onValueChange={onValueChange}
      />,
    );
    await click(radios()[1]!);
    expect(onValueChange).not.toHaveBeenCalled();
    expect(checked()).toBe("Visual");
  });
});

describe("Textarea", () => {
  it("passes what is typed to its handler and submits it", async () => {
    const onChange = vi.fn();
    const { container } = await mount(
      <form>
        <Textarea name="note" aria-label="Note" onChange={onChange} />
      </form>,
    );
    const field = container.querySelector("textarea")!;
    await act(async () => {
      // As typing does: the native setter, then the input event.
      Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        "value",
      )!.set!.call(field, "Revenue of the iOS app");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(onChange).toHaveBeenCalledOnce();
    expect(sent(container.querySelector("form")!)).toEqual([
      ["note", "Revenue of the iOS app"],
    ]);
  });
});
