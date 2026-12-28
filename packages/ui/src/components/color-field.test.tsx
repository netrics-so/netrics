// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { cleanup, click, mount, press, settle } from "../test/dom";

import { parseHex as parseHexForTest } from "../lib/hex-color";

import {
  ColorField,
  type ColorFieldProps,
  type ColorFieldTextChange,
} from "./color-field";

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

type Props = Partial<Omit<ColorFieldProps, "text" | "onTextChange">> & {
  onTextChange?: ColorFieldTextChange;
  onChange?: (value: string) => void;
  /** Hears where each colour came from. */
  onHow?: (how: string) => void;
};

/** A ColorField whose value lives in state, as a page keeps it. */
function Controlled({
  onChange,
  onHow,
  value: initial = "#336699",
  ...rest
}: Props) {
  const [value, setValue] = useState(initial);
  return (
    <ColorField
      label="Background"
      pickerLabel="Pick Background"
      invalidLabel="Enter a colour as #rrggbb."
      {...rest}
      value={value}
      onValueChange={(next, how) => {
        setValue(next);
        onChange?.(next);
        onHow?.(how);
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

  it("a paste that changed nothing does not make the next keystroke a paste", async () => {
    const onChange = vi.fn();
    await mount(<Controlled onChange={onChange} />);
    await setValue(text(), "#f0");
    // A paste that inserts nothing: the browser fires no input for it.
    await act(async () => {
      text().dispatchEvent(new Event("paste", { bubbles: true }));
    });
    // Then a typed 0: an input event that says it was typed.
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!.call(text(), "#f00");
      text().dispatchEvent(
        new InputEvent("input", { bubbles: true, inputType: "insertText" }),
      );
    });
    await settle();
    expect(text().value).toBe("#f00");
    expect(onChange).not.toHaveBeenCalled();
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

  it("says whether a colour was typed or picked, and when the picker closed on one", async () => {
    const onChange = vi.fn();
    const onHow = vi.fn();
    const onPickCommitted = vi.fn();
    await mount(
      <Controlled
        onChange={onChange}
        onHow={onHow}
        onPickCommitted={onPickCommitted}
      />,
    );
    await setValue(text(), "#123456");
    await setValue(picker()!, "#00ff00");
    await setValue(picker()!, "#00ee00");
    expect(onChange.mock.calls.flat()).toEqual([
      "#123456",
      "#00ff00",
      "#00ee00",
    ]);
    expect(onHow.mock.calls.flat()).toEqual(["typed", "picked", "picked"]);
    expect(onPickCommitted).not.toHaveBeenCalled();
    await act(async () => {
      picker()!.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(onPickCommitted).toHaveBeenCalledTimes(1);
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

  it("an unfinished text marks the text field, not the picker (its colour is valid)", async () => {
    await mount(<Controlled />);
    await setValue(text(), "#12");
    expect(text().getAttribute("aria-invalid")).toBe("true");
    expect(picker()!.hasAttribute("aria-invalid")).toBe(false);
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

  it("warning reaches its Field", async () => {
    await mount(
      <Controlled
        description="The page behind every slide."
        warning="3.4:1 on the background: hard to read on a TV."
      />,
    );
    // Not invalid: the colour is usable.
    expect(text().hasAttribute("aria-invalid")).toBe(false);
    expect(picker()!.hasAttribute("aria-invalid")).toBe(false);
    const describedBy = text().getAttribute("aria-describedby")!;
    expect(picker()!.getAttribute("aria-describedby")).toBe(describedBy);
    const line = document.getElementById(describedBy)!;
    expect(line.textContent).toBe(
      "3.4:1 on the background: hard to read on a TV.",
    );
    expect(
      line
        .querySelector('[data-slot="inline-message"]')!
        .getAttribute("data-tone"),
    ).toBe("warn");
    // An unfinished text's message wins over the warning.
    await setValue(text(), "#12");
    expect(
      document.getElementById(text().getAttribute("aria-describedby")!)!
        .textContent,
    ).toBe("Enter a colour as #rrggbb.");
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

  describe("the text's state (onTextChange)", () => {
    it('typing "#12" reports invalid, completing it reports valid with the value, clearing reports invalid', async () => {
      const onTextChange = vi.fn();
      await mount(<Controlled onTextChange={onTextChange} />);
      await setValue(text(), "#12");
      expect(onTextChange).toHaveBeenLastCalledWith("#12", null);
      await type(text(), "3456");
      expect(onTextChange).toHaveBeenLastCalledWith("#123456", "#123456");
      await setValue(text(), "");
      // An empty field is no colour (parseHex("") is null): invalid.
      expect(onTextChange).toHaveBeenLastCalledWith("", null);
      expect(text().getAttribute("aria-invalid")).toBe("true");
    });

    it("reports the short form as the colour it names before it is taken", async () => {
      const onTextChange = vi.fn();
      const onChange = vi.fn();
      await mount(
        <Controlled onTextChange={onTextChange} onChange={onChange} />,
      );
      await setValue(text(), "#abc");
      expect(onTextChange).toHaveBeenLastCalledWith("#abc", "#aabbcc");
      expect(onChange).not.toHaveBeenCalled();
      await blur(text());
      expect(onChange).toHaveBeenCalledWith("#aabbcc");
      expect(onTextChange).toHaveBeenLastCalledWith("#aabbcc", "#aabbcc");
    });

    it("reports the picker's colour", async () => {
      const onTextChange = vi.fn();
      await mount(<Controlled onTextChange={onTextChange} />);
      await setValue(picker()!, "#00ff00");
      expect(onTextChange).toHaveBeenLastCalledWith("#00ff00", "#00ff00");
    });

    it("reports a value the page sets (a reset to another colour)", async () => {
      const onTextChange = vi.fn();
      const field = (value: string) => (
        <ColorField
          label="Background"
          pickerLabel="Pick Background"
          value={value}
          onValueChange={() => {}}
          onTextChange={onTextChange}
        />
      );
      const view = await mount(field("#336699"));
      await setValue(text(), "#12");
      await view.rerender(field("#000000"));
      expect(text().value).toBe("#000000");
      expect(onTextChange).toHaveBeenLastCalledWith("#000000", "#000000");
    });
  });

  describe("a page that controls the text (text + onTextChange)", () => {
    /** The theme editor's shape: a stored colour, the field's text, Reset. */
    function Editor({ stored = "#1f6feb" }: { stored?: string }) {
      const [value, setValue] = useState(stored);
      const [draft, setDraft] = useState(stored);
      const invalid = parseHexForTest(draft) === null;
      return (
        <>
          <ColorField
            label="Accent"
            pickerLabel="Pick Accent"
            invalidLabel="Enter a colour as #rrggbb."
            value={value}
            onValueChange={setValue}
            text={draft}
            onTextChange={(next) => setDraft(next)}
          />
          <button type="button" disabled={invalid} data-testid="save">
            Save
          </button>
          <button
            type="button"
            data-testid="reset"
            onClick={() => {
              setValue(stored);
              setDraft(stored);
            }}
          >
            Reset
          </button>
        </>
      );
    }
    const button = (id: string) =>
      document.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`)!;

    it('type "#12", reset to the same stored colour: the field shows the stored colour, no error', async () => {
      await mount(<Editor />);
      await setValue(text(), "#12");
      expect(text().value).toBe("#12");
      expect(button("save").disabled).toBe(true);
      await act(async () => button("reset").click());
      await settle();
      expect(text().value).toBe("#1f6feb");
      expect(text().hasAttribute("aria-invalid")).toBe(false);
      expect(
        document.querySelector('[data-slot="field-error"]')!.textContent,
      ).toBe("");
      expect(button("save").disabled).toBe(false);
    });

    it("shows the page's text and still takes a whole colour typed into it", async () => {
      await mount(<Editor />);
      await type(text(), "");
      await setValue(text(), "#00aa00");
      expect(text().value).toBe("#00aa00");
      expect(swatchColor()).toBe("#00aa00");
    });
  });

  describe("in a native form", () => {
    function Form({
      onSubmit,
      disabled,
    }: {
      onSubmit: (data: FormData) => void;
      disabled?: boolean;
    }) {
      return (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit(new FormData(event.currentTarget));
          }}
        >
          <Controlled name="background" disabled={disabled} />
          <button type="submit" data-testid="submit">
            Save
          </button>
        </form>
      );
    }
    const form = () => document.querySelector("form")!;
    const submitButton = () =>
      document.querySelector<HTMLButtonElement>('[data-testid="submit"]')!;

    it('holding "#12" the form is refused: on Enter and on the submit button, with the field\'s own message', async () => {
      const onSubmit = vi.fn();
      await mount(<Form onSubmit={onSubmit} />);
      await setValue(text(), "#12");
      expect(text().validity.valid).toBe(false);
      expect(text().validationMessage).toBe("Enter a colour as #rrggbb.");
      expect(text().getAttribute("aria-invalid")).toBe("true");
      await press("Enter", {}, text());
      await act(async () => form().requestSubmit());
      await click(submitButton());
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it("with a valid colour it submits that colour, not the typed text", async () => {
      const onSubmit = vi.fn();
      await mount(<Form onSubmit={onSubmit} />);
      await setValue(text(), "#ABC");
      expect(text().validity.valid).toBe(true);
      await click(submitButton());
      expect(onSubmit).toHaveBeenCalledTimes(1);
      const data = onSubmit.mock.calls[0]![0] as FormData;
      expect(data.getAll("background")).toEqual(["#aabbcc"]);
      expect(text().name).toBe("");
    });

    it("disabled, it submits nothing", async () => {
      const onSubmit = vi.fn();
      await mount(<Form onSubmit={onSubmit} disabled />);
      await click(submitButton());
      expect(onSubmit).toHaveBeenCalledTimes(1);
      const data = onSubmit.mock.calls[0]![0] as FormData;
      expect(data.getAll("background")).toEqual([]);
    });
  });

  describe("the two pairs never disagree", () => {
    it("a page that sets a new colour (Reload) without the text: the text follows it, the draft is dropped", async () => {
      const onTextChange = vi.fn();
      function Page({ value }: { value: string }) {
        const [draft, setDraft] = useState("#336699");
        return (
          <ColorField
            label="Accent"
            pickerLabel="Pick Accent"
            value={value}
            onValueChange={() => {}}
            text={draft}
            onTextChange={(next, colour) => {
              setDraft(next);
              onTextChange(next, colour);
            }}
          />
        );
      }
      const view = await mount(<Page value="#336699" />);
      await setValue(text(), "#12");
      await view.rerender(<Page value="#000000" />);
      expect(text().value).toBe("#000000");
      expect(swatchColor()).toBe("#000000");
      expect(text().hasAttribute("aria-invalid")).toBe(false);
      expect(onTextChange).toHaveBeenLastCalledWith("#000000", "#000000");
    });
  });

  describe("a page that echoes the colour late", () => {
    it("an echo of an earlier colour does not overwrite what was typed since", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      try {
        function Echo() {
          const [value, setValue] = useState("#336699");
          return (
            <ColorField
              label="Accent"
              pickerLabel="Pick Accent"
              value={value}
              // A transition or a debounce: the page takes the colour later.
              onValueChange={(next) => setTimeout(() => setValue(next), 50)}
            />
          );
        }
        await mount(<Echo />);
        await setValue(text(), "#123456");
        await type(text(), "7");
        expect(text().value).toBe("#1234567");
        await act(async () => {
          vi.advanceTimersByTime(100);
        });
        await settle();
        expect(text().value).toBe("#1234567");
        expect(swatchColor()).toBe("#123456");
        expect(text().getAttribute("aria-invalid")).toBe("true");
      } finally {
        vi.useRealTimers();
      }
    });

    it("a colour the field did not report still replaces the text (Reload)", async () => {
      const view = await mount(
        <ColorField
          label="Accent"
          pickerLabel="Pick Accent"
          value="#336699"
          onValueChange={() => {}}
        />,
      );
      await setValue(text(), "#12");
      await view.rerender(
        <ColorField
          label="Accent"
          pickerLabel="Pick Accent"
          value="#000000"
          onValueChange={() => {}}
        />,
      );
      expect(text().value).toBe("#000000");
    });

    it("a colour it reported earlier, sent again by the page later, replaces the text", async () => {
      let set: (value: string) => void = () => {};
      function Page() {
        const [value, setValue] = useState("#336699");
        set = setValue;
        return (
          <ColorField
            label="Accent"
            pickerLabel="Pick Accent"
            value={value}
            onValueChange={setValue}
          />
        );
      }
      await mount(<Page />);
      await setValue(text(), "#123456"); // reported, the page takes it
      await act(async () => set("#abcdef")); // another theme chosen
      await settle();
      expect(text().value).toBe("#abcdef");
      await act(async () => set("#123456")); // Undo: back to the first
      await settle();
      expect(text().value).toBe("#123456");
      expect(swatchColor()).toBe("#123456");
    });
  });
});
