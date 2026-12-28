// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { act } from "react";

import { cleanup, click, mount, press } from "../test/dom";

import { CardOption, CardOptionGroup } from "./card";
import { RadioGroup } from "./radio-group";
import { Switch } from "./switch";

/*
 * Switch, a RadioGroup option and a CardOption disabled with a reason, as
 * Checkbox has it: the reason is shown under the control and describes
 * it, nothing changes or chooses it, and it is aria-disabled, never dimmed
 * as a whole (the reason is text to read). A Switch stays in the tab
 * order; a radio, like any disabled option of a radiogroup, is skipped by
 * the arrow keys (the group has one tab stop) and read with its reason in
 * the reading order.
 */

afterEach(cleanup);

const REASON = "Ask an admin to change it.";

/** The text of the elements an element's aria-describedby names. */
const description = (element: Element) =>
  (element.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" | ");

describe("Switch with disabledReason", () => {
  it("stays focusable, says why and does not change", async () => {
    const onCheckedChange = vi.fn();
    await mount(
      <Switch
        checked={false}
        onCheckedChange={onCheckedChange}
        label="Alert me"
        description="Email and in-app."
        disabled
        disabledReason={REASON}
        name="alerts"
      />,
    );
    const control = document.querySelector<HTMLElement>('[role="switch"]')!;
    expect(control.getAttribute("aria-disabled")).toBe("true");
    expect(control.hasAttribute("disabled")).toBe(false);
    expect(control.tabIndex).toBe(0);
    expect(description(control)).toBe(`Email and in-app. | ${REASON}`);
    await click(document.querySelector("label")!);
    control.focus();
    await press(" ");
    expect(onCheckedChange).not.toHaveBeenCalled();
    expect(control.getAttribute("aria-checked")).toBe("false");
    // Nothing is submitted for a switch that cannot be used.
    expect(document.querySelector('input[name="alerts"]')).toBeNull();
  });

  it("without disabled the reason is not shown", async () => {
    await mount(
      <Switch
        defaultChecked
        label="Alert me"
        disabledReason={REASON}
        name="alerts"
      />,
    );
    expect(document.body.textContent).not.toContain(REASON);
    const control = document.querySelector('[role="switch"]')!;
    expect(control.hasAttribute("aria-disabled")).toBe(false);
  });
});

describe("RadioGroup option with disabledReason", () => {
  const options = [
    { value: "all", label: "All projects" },
    {
      value: "some",
      label: "Selected projects",
      disabled: true,
      disabledReason: REASON,
    },
  ];

  it("says why, is skipped by the arrow keys and is never chosen", async () => {
    const onValueChange = vi.fn();
    await mount(
      <RadioGroup
        label="Access"
        options={options}
        value="all"
        onValueChange={onValueChange}
      />,
    );
    const radios = [
      ...document.querySelectorAll<HTMLElement>('[role="radio"]'),
    ];
    const locked = radios[1]!;
    expect(locked.getAttribute("aria-disabled")).toBe("true");
    expect(locked.hasAttribute("data-disabled")).toBe(false);
    expect(description(locked)).toBe(REASON);
    radios[0]!.focus();
    await press("ArrowDown");
    expect(document.activeElement).not.toBe(locked);
    await click(locked);
    await click(locked.closest("label")!);
    expect(onValueChange).not.toHaveBeenCalled();
    expect(radios.map((radio) => radio.getAttribute("aria-checked"))).toEqual([
      "true",
      "false",
    ]);
  });

  it("uncontrolled, the group keeps its value", async () => {
    await mount(
      <RadioGroup label="Access" options={options} defaultValue="all" />,
    );
    const locked = document.querySelectorAll<HTMLElement>('[role="radio"]')[1]!;
    await click(locked);
    expect(locked.getAttribute("aria-checked")).toBe("false");
  });
});

describe("CardOption with disabledReason", () => {
  it("says why inside the card, legible, and is never chosen", async () => {
    const onValueChange = vi.fn();
    await mount(
      <CardOptionGroup
        label="Interval"
        value="hourly"
        onValueChange={onValueChange}
      >
        <CardOption value="hourly" title="Hourly" />
        <CardOption
          value="minute"
          title="Every minute"
          description="For live screens."
          disabled
          disabledReason={REASON}
        />
      </CardOptionGroup>,
    );
    const radios = [
      ...document.querySelectorAll<HTMLElement>('[role="radio"]'),
    ];
    const locked = radios[1]!;
    expect(locked.getAttribute("aria-disabled")).toBe("true");
    expect(locked.hasAttribute("data-disabled")).toBe(false);
    expect(locked.textContent).toContain(REASON);
    expect(description(locked)).toBe(`For live screens. | ${REASON}`);
    // Legible: not faded as a whole, as a disabled card without a reason.
    expect(locked.className).toContain("data-reason:bg-subtle");
    expect(locked.hasAttribute("data-reason")).toBe(true);
    radios[0]!.focus();
    await press("ArrowRight");
    expect(document.activeElement).not.toBe(locked);
    await click(locked);
    expect(onValueChange).not.toHaveBeenCalled();
    expect(locked.getAttribute("aria-checked")).toBe("false");
  });
});

/*
 * A mouse press focuses the option before its click. After an arrow key
 * that left the focus where it was (the only other option is the held
 * one, which the arrow keys skip), Base UI still counts the group as
 * touched and chooses the next radio that takes the focus. A held option
 * must not be chosen that way.
 */
describe("an option held with a reason, focused after an arrow key", () => {
  const focus = async (element: HTMLElement) => {
    await act(async () => element.focus());
  };

  it("CardOption is not chosen", async () => {
    const onValueChange = vi.fn();
    await mount(
      <CardOptionGroup
        label="Interval"
        value="hourly"
        onValueChange={onValueChange}
      >
        <CardOption value="hourly" title="Hourly" />
        <CardOption
          value="minute"
          title="Every minute"
          disabled
          disabledReason={REASON}
        />
      </CardOptionGroup>,
    );
    const radios = [
      ...document.querySelectorAll<HTMLElement>('[role="radio"]'),
    ];
    radios[0]!.focus();
    await press("ArrowRight");
    expect(document.activeElement).toBe(radios[0]);
    await focus(radios[1]!);
    expect(document.activeElement).toBe(radios[1]);
    expect(onValueChange).not.toHaveBeenCalled();
    expect(radios[1]!.getAttribute("aria-checked")).toBe("false");
  });

  it("a RadioGroup option is not chosen", async () => {
    const onValueChange = vi.fn();
    await mount(
      <RadioGroup
        label="Access"
        options={[
          { value: "all", label: "All projects" },
          {
            value: "some",
            label: "Selected projects",
            disabled: true,
            disabledReason: REASON,
          },
        ]}
        value="all"
        onValueChange={onValueChange}
      />,
    );
    const radios = [
      ...document.querySelectorAll<HTMLElement>('[role="radio"]'),
    ];
    radios[0]!.focus();
    await press("ArrowDown");
    expect(document.activeElement).toBe(radios[0]);
    await focus(radios[1]!);
    expect(document.activeElement).toBe(radios[1]);
    expect(onValueChange).not.toHaveBeenCalled();
    expect(radios[1]!.getAttribute("aria-checked")).toBe("false");
  });
});
