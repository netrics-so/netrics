// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { cleanup, click, mount, press, settle } from "../test/dom";

import { Field } from "./field";
import { NumberField, type NumberFieldProps } from "./number-field";

afterEach(cleanup);

const LABELS = { increment: "Increase", decrement: "Decrease" };

const input = () =>
  document.querySelector<HTMLInputElement>('[data-slot="number-field-input"]')!;
const stepper = (name: string) =>
  document.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)!;

async function type(text: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(input(), text);
    input().dispatchEvent(new Event("input", { bubbles: true }));
  });
  await settle();
}

type Heard = {
  values: (number | null)[];
  texts: [string, number | null][];
};

/** A controlled field that records what it hears. */
function Controlled({
  initial,
  heard,
  ...props
}: Omit<NumberFieldProps, "value" | "onValueChange" | "labels"> & {
  initial: number | null;
  heard: Heard;
}) {
  const [value, setValue] = useState(initial);
  return (
    <Field label="Duration">
      <NumberField
        {...props}
        labels={LABELS}
        value={value}
        onValueChange={(next) => {
          heard.values.push(next);
          setValue(next);
        }}
        onTextChange={(text, parsed) => heard.texts.push([text, parsed])}
      />
    </Field>
  );
}

const fresh = (): Heard => ({ values: [], texts: [] });

describe("NumberField", () => {
  it("shows the unit inside the field", async () => {
    await mount(<Controlled initial={15} unit="s" heard={fresh()} />);
    const box = document.querySelector('[data-slot="number-field"]')!;
    const unit = box.querySelector('[data-slot="number-field-unit"]')!;
    expect(unit.textContent).toBe("s");
    // Inside the field's box, after the text, and said with the value.
    expect(box.contains(input())).toBe(true);
    expect(
      input().compareDocumentPosition(unit) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(unit.getAttribute("aria-hidden")).toBe("true");
    expect(input().getAttribute("aria-valuetext")).toBe("15 s");
    expect(input().value).toBe("15");
    // A spin button named by its Field.
    expect(input().getAttribute("role")).toBe("spinbutton");
    const label = document.querySelector("label")!;
    expect(label.htmlFor).toBe(input().id);
  });

  it("ArrowUp adds step, PageUp 10 × step, both stop at max", async () => {
    const heard = fresh();
    await mount(
      <Controlled initial={20} min={5} max={60} step={5} heard={heard} />,
    );
    input().focus();
    await press("ArrowUp");
    expect(input().value).toBe("25");
    await press("PageUp");
    expect(input().value).toBe("60"); // 25 + 50, stopped at 60
    await press("ArrowUp");
    expect(input().value).toBe("60");
    await press("PageDown");
    expect(input().value).toBe("10");
    await press("ArrowDown");
    await press("ArrowDown");
    expect(input().value).toBe("5"); // stopped at min
    expect(heard.values).toEqual([25, 60, 10, 5]);
    expect(input().getAttribute("aria-valuenow")).toBe("5");
    expect(input().getAttribute("aria-valuemin")).toBe("5");
    expect(input().getAttribute("aria-valuemax")).toBe("60");
  });

  it("the stepper buttons are named by labels and disabled at the limits", async () => {
    const heard = fresh();
    await mount(<Controlled initial={11} min={1} max={12} heard={heard} />);
    const up = stepper("Increase");
    const down = stepper("Decrease");
    expect(up).not.toBeNull();
    expect(down).not.toBeNull();
    // Keys step the field: the buttons are not extra tab stops.
    expect(up.tabIndex).toBe(-1);
    expect(up.getAttribute("aria-controls")).toBe(input().id);
    expect(up.disabled).toBe(false);
    await click(up);
    expect(input().value).toBe("12");
    expect(up.disabled).toBe(true);
    expect(down.disabled).toBe(false);
    await type("1");
    expect(down.disabled).toBe(true);
    expect(up.disabled).toBe(false);
    expect(heard.values).toEqual([12, 1]);
  });

  it('"1," and "abc" are reported by onTextChange with null and never reach onValueChange', async () => {
    const heard = fresh();
    await mount(<Controlled initial={3} step={0.5} heard={heard} />);
    await type("1,");
    await type("abc");
    expect(heard.values).toEqual([]);
    expect(heard.texts).toEqual([
      ["1,", null],
      ["abc", null],
    ]);
    // Kept as typed, marked invalid; not replaced on leaving.
    expect(input().value).toBe("abc");
    expect(input().getAttribute("aria-invalid")).toBe("true");
    await act(async () => input().blur());
    expect(input().value).toBe("abc");
    // A finished number with either separator is taken.
    await type("1,5");
    expect(heard.values).toEqual([1.5]);
    expect(input().getAttribute("aria-invalid")).toBeNull();
  });

  it("a value outside min/max is reported, not committed", async () => {
    const heard = fresh();
    await mount(
      <Controlled initial={15} min={5} max={3600} unit="s" heard={heard} />,
    );
    await type("4");
    await type("3601");
    expect(heard.values).toEqual([]);
    expect(heard.texts).toEqual([
      ["4", null],
      ["3601", null],
    ]);
    expect(input().getAttribute("aria-invalid")).toBe("true");
    // ArrowDown from a text out of range steps from the nearest limit.
    input().focus();
    await press("ArrowDown");
    expect(input().value).toBe("3600");
    expect(heard.values).toEqual([3600]);
  });

  it("empty is no value (null), not an unfinished text", async () => {
    const heard = fresh();
    await mount(<Controlled initial={15} heard={heard} />);
    await type("");
    expect(heard.values).toEqual([null]);
    expect(heard.texts).toEqual([["", null]]);
    expect(input().getAttribute("aria-invalid")).toBeNull();
  });

  it("whole numbers for a whole step; a new value from the page replaces the text", async () => {
    const heard = fresh();
    let set: (value: number | null) => void = () => {};
    function Page() {
      const [value, setValue] = useState<number | null>(4);
      set = setValue;
      return (
        <NumberField
          aria-label="Column"
          labels={LABELS}
          value={value}
          onValueChange={setValue}
          onTextChange={(text, parsed) => heard.texts.push([text, parsed])}
        />
      );
    }
    await mount(<Page />);
    await type("2.5");
    expect(heard.texts).toEqual([["2.5", null]]);
    await act(async () => set(7));
    await settle();
    expect(input().value).toBe("7");
    expect(heard.texts.at(-1)).toEqual(["7", 7]);
  });

  it("disabled: the field and its steppers; read-only: no steppers", async () => {
    const { rerender } = await mount(
      <NumberField
        aria-label="Rows"
        labels={LABELS}
        value={5}
        onValueChange={() => {}}
        disabled
      />,
    );
    expect(input().disabled).toBe(true);
    expect(stepper("Increase").disabled).toBe(true);
    expect(stepper("Decrease").disabled).toBe(true);
    await rerender(
      <NumberField
        aria-label="Rows"
        labels={LABELS}
        value={5}
        onValueChange={() => {}}
        readOnly
      />,
    );
    expect(input().readOnly).toBe(true);
    expect(stepper("Increase")).toBeNull();
    input().focus();
    await press("ArrowUp");
    expect(input().value).toBe("5");
  });

  it("passes native attributes to the input and takes Field's error", async () => {
    await mount(
      <Field label="Bars" error="Another widget is there.">
        <NumberField
          labels={LABELS}
          value={3}
          onValueChange={() => {}}
          data-testid="bars"
          aria-describedby="extra"
        />
      </Field>,
    );
    const element = document.querySelector('[data-testid="bars"]')!;
    expect(element).toBe(input());
    expect(element.getAttribute("aria-invalid")).toBe("true");
    expect(element.getAttribute("aria-describedby")!.split(" ")[0]).toBe(
      "extra",
    );
  });
});
