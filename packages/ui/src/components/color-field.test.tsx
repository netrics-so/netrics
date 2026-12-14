// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { cleanup, mount, settle } from "../test/dom";

import { ColorField, type ColorFieldProps } from "./color-field";

afterEach(cleanup);

const text = () =>
  document.querySelector<HTMLInputElement>('[data-slot="color-field-input"]')!;
const picker = () =>
  document.querySelector<HTMLInputElement>('input[type="color"]');
const swatch = () =>
  document.querySelector<HTMLElement>('[data-slot="color-field-swatch"]')!;
const swatchColor = () =>
  swatch().style.getPropertyValue("--color-field-swatch");

/** Sets an input's value as typing or pasting does, and fires input. */
async function setValue(input: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await settle();
}

/** Types `value` one character at a time after what is there. */
async function type(input: HTMLInputElement, value: string) {
  for (const character of value) await setValue(input, input.value + character);
}

async function paste(input: HTMLInputElement, value: string) {
  await act(async () => {
    input.dispatchEvent(new Event("paste", { bubbles: true }));
  });
  await setValue(input, value);
}

async function blur(input: HTMLInputElement) {
  await act(async () => {
    input.focus();
    input.blur();
  });
  await settle();
}

type Props = Partial<ColorFieldProps> & { onChange?: (value: string) => void };

/** A ColorField whose value lives in state, as a page keeps it. */
function Controlled({ onChange, value: initial = "#336699", ...rest }: Props) {
  const [value, setValue] = useState(initial);
  return (
    <ColorField
      label="Background"
      pickerLabel="Pick Background"
      invalidLabel="Enter a colour as #rrggbb."
      {...rest}
      value={value}
      onValueChange={(next) => {
        setValue(next);
        onChange?.(next);
      }}
    />
  );
}

describe("ColorField", () => {
  it('typing "#12" keeps the swatch on the last colour, marks the input invalid and does not call onValueChange', async () => {
    const onChange = vi.fn();
    await mount(<Controlled onChange={onChange} />);
    await setValue(text(), "");
    await type(text(), "#12");
    expect(text().value).toBe("#12");
    expect(swatchColor()).toBe("#336699");
    expect(picker()!.value).toBe("#336699");
    expect(text().getAttribute("aria-invalid")).toBe("true");
    const error = document.querySelector('[data-slot="field-error"]')!;
    expect(error.textContent).toBe("Enter a colour as #rrggbb.");
    expect(onChange).not.toHaveBeenCalled();
  });

  it('finishing "#123456" calls it once', async () => {
    const onChange = vi.fn();
    await mount(<Controlled onChange={onChange} />);
    await setValue(text(), "");
    await type(text(), "#123456");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("#123456");
    expect(swatchColor()).toBe("#123456");
    expect(text().hasAttribute("aria-invalid")).toBe(false);
  });

  it("takes upper case as the same colour, in lower case", async () => {
    const onChange = vi.fn();
    await mount(<Controlled onChange={onChange} />);
    await setValue(text(), "#AABBCC");
    expect(onChange).toHaveBeenCalledWith("#aabbcc");
  });

  it("takes the short form when it is pasted or the field is left, not while it is typed", async () => {
    const onChange = vi.fn();
    await mount(<Controlled onChange={onChange} />);
    await setValue(text(), "");
    await type(text(), "#abc");
    expect(onChange).not.toHaveBeenCalled();
    await blur(text());
    expect(onChange).toHaveBeenCalledWith("#aabbcc");
    expect(text().value).toBe("#aabbcc");

    await paste(text(), " f00 ");
    expect(onChange).toHaveBeenLastCalledWith("#ff0000");
    expect(text().value).toBe("#ff0000");
  });

  it("refuses an rgb() paste with the field's message and keeps the colour", async () => {
    const onChange = vi.fn();
    await mount(<Controlled onChange={onChange} />);
    await paste(text(), "rgb(1, 2, 3)");
    expect(onChange).not.toHaveBeenCalled();
    expect(text().getAttribute("aria-invalid")).toBe("true");
    expect(swatchColor()).toBe("#336699");
  });

  it("follows a new value from the page (a reset)", async () => {
    const view = await mount(
      <ColorField
        label="Background"
        pickerLabel="Pick Background"
        value="#336699"
        onValueChange={() => {}}
      />,
    );
    await view.rerender(
      <ColorField
        label="Background"
        pickerLabel="Pick Background"
        value="#000000"
        onValueChange={() => {}}
      />,
    );
    expect(text().value).toBe("#000000");
    expect(swatchColor()).toBe("#000000");
  });

  it("the picker sets the colour and the text", async () => {
    const onChange = vi.fn();
    await mount(<Controlled onChange={onChange} />);
    await setValue(picker()!, "#00ff00");
    expect(onChange).toHaveBeenCalledWith("#00ff00");
    expect(text().value).toBe("#00ff00");
  });

  it("the swatch and the input share one label and one message", async () => {
    await mount(<Controlled description="The page behind every slide." />);
    const labels = document.querySelectorAll("label");
    expect(labels).toHaveLength(1);
    expect(labels[0]!.htmlFor).toBe(text().id);
    expect(labels[0]!.textContent).toBe("Background");
    expect(picker()!.getAttribute("aria-label")).toBe("Pick Background");
    const describedBy = text().getAttribute("aria-describedby")!;
    expect(describedBy).toBeTruthy();
    expect(picker()!.getAttribute("aria-describedby")).toBe(describedBy);
    expect(document.getElementById(describedBy)!.textContent).toBe(
      "The page behind every slide.",
    );
    const group = document.querySelector('[role="group"]')!;
    expect(group.getAttribute("aria-labelledby")).toBe(labels[0]!.id);
  });

  it("an error replaces the description and marks both controls", async () => {
    await mount(
      <Controlled
        description="The page behind every slide."
        error="Text on surface is 2.9:1, too low."
      />,
    );
    expect(text().getAttribute("aria-invalid")).toBe("true");
    expect(picker()!.getAttribute("aria-invalid")).toBe("true");
    const describedBy = text().getAttribute("aria-describedby")!;
    expect(document.getElementById(describedBy)!.textContent).toBe(
      "Text on surface is 2.9:1, too low.",
    );
  });

  it("readOnly renders no colour input", async () => {
    await mount(<Controlled readOnly />);
    expect(picker()).toBeNull();
    expect(text().readOnly).toBe(true);
    expect(swatchColor()).toBe("#336699");
  });

  it("disabled disables both controls", async () => {
    await mount(<Controlled disabled />);
    expect(text().disabled).toBe(true);
    expect(picker()!.disabled).toBe(true);
  });

  it("submits the colour under its name", async () => {
    await mount(<Controlled name="background" />);
    expect(text().name).toBe("background");
  });

  it("passes native attributes to the text input", async () => {
    await mount(
      <Controlled
        id="theme-background"
        data-testid="background"
        aria-describedby="contrast-note"
      />,
    );
    const input = text();
    expect(input.id).toBe("theme-background");
    expect(input.getAttribute("data-testid")).toBe("background");
    expect(input.getAttribute("aria-describedby")!.split(" ")[0]).toBe(
      "contrast-note",
    );
  });
});
