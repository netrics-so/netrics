// @vitest-environment jsdom
import { act, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { cleanup, mount, settle } from "../test/dom";

import { Field } from "./field";
import { Input } from "./input";

afterEach(cleanup);

/** Types `value` at the end of the input, as a keyboard does. */
async function type(input: HTMLInputElement, value: string) {
  for (const character of value) {
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!.call(input, input.value + character);
      input.setSelectionRange(input.value.length, input.value.length);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await settle();
  }
}

describe("Input", () => {
  it("is a 44 px native input with the control radius", () => {
    const html = renderToStaticMarkup(
      <Input name="name" placeholder="e.g. Stripe production" />,
    );
    expect(html).toMatch(/^<input/);
    expect(html).toContain('data-slot="input"');
    expect(html).toContain('name="name"');
    expect(html).toContain('placeholder="e.g. Stripe production"');
    expect(html).toMatch(/class="[^"]*\bh-11\b/);
    expect(html).toMatch(/class="[^"]*\brounded-control\b/);
  });

  it("draws focus with the accent and the error with --bad", () => {
    const html = renderToStaticMarkup(<Input />);
    expect(html).toContain("focus-visible:field-focus");
    expect(html).toContain("aria-invalid:field-invalid");
  });

  it("keeps its own surface and ink when the browser autofills it", () => {
    const html = renderToStaticMarkup(<Input autoComplete="username" />);
    expect(html).toContain("autofill:field-autofill");
  });

  it("reads placeholders in ink-muted, not the 3:1 faint ink", () => {
    const html = renderToStaticMarkup(<Input />);
    expect(html).toContain("placeholder:text-ink-muted");
    expect(html).not.toContain("placeholder:text-ink-faint");
  });

  it("is quieter when read-only, as a field (not as any :read-only element)", () => {
    const html = renderToStaticMarkup(<Input readOnly />);
    expect(html).toContain(
      "[&amp;:is(input,textarea)]:read-only:enabled:bg-subtle",
    );
  });

  it("passes native props and merges classes", () => {
    const html = renderToStaticMarkup(
      <Input type="email" readOnly disabled className="max-w-80" />,
    );
    expect(html).toContain('type="email"');
    expect(html).toContain("readOnly");
    expect(html).toContain('disabled=""');
    expect(html).toMatch(/class="[^"]*\bmax-w-80\b/);
  });

  describe("variant code", () => {
    it("variant code has the monospace class and uppercases what is typed", async () => {
      const onChange = vi.fn();
      function Code() {
        const [code, setCode] = useState("");
        return (
          <Input
            variant="code"
            aria-label="Code"
            value={code}
            onChange={(event) => {
              setCode(event.target.value);
              onChange(event.target.value);
            }}
          />
        );
      }
      await mount(<Code />);
      const input = document.querySelector("input")!;
      expect(input.className).toMatch(/\bfont-mono\b/);
      expect(input.className).toMatch(/\buppercase\b/);
      expect(input.getAttribute("data-variant")).toBe("code");
      await type(input, "ab3k-9x");
      expect(input.value).toBe("AB3K-9X");
      expect(onChange).toHaveBeenLastCalledWith("AB3K-9X");
    });

    it("uppercases an uncontrolled field and a pasted code, keeping the caret", async () => {
      await mount(<Input variant="code" aria-label="Code" defaultValue="" />);
      const input = document.querySelector("input")!;
      await act(async () => {
        Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          "value",
        )!.set!.call(input, "ab3k 9xq2");
        input.setSelectionRange(4, 4);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await settle();
      expect(input.value).toBe("AB3K 9XQ2");
      expect(input.selectionStart).toBe(4);
    });

    it("is a one-time code field: no spelling, capitals, left to right", () => {
      const html = renderToStaticMarkup(
        <Input variant="code" aria-label="Code" />,
      );
      expect(html).toContain('autoCapitalize="characters"');
      expect(html).toContain('spellCheck="false"');
      expect(html).toContain('autoComplete="one-time-code"');
      expect(html).toContain('dir="ltr"');
      expect(html).toMatch(/class="[^"]*\bh-11\b/);
    });

    it("lets the caller override its defaults", () => {
      const html = renderToStaticMarkup(
        <Input variant="code" aria-label="Code" autoComplete="off" />,
      );
      expect(html).toContain('autoComplete="off"');
    });

    it("the default variant stays a plain input with no handler of its own", () => {
      const html = renderToStaticMarkup(<Input defaultValue="ab" />);
      expect(html).not.toContain("font-mono");
      expect(html).not.toContain("data-variant");
    });
  });
});

describe("Input with a suffix", () => {
  it("shows the unit after the value, inside the field, and says it with the value", async () => {
    await mount(
      <Field label="Target" description="Per month.">
        <Input defaultValue="1000" suffix="EUR" inputMode="decimal" />
      </Field>,
    );
    const input = document.querySelector("input")!;
    const box = input.closest('[data-slot="input-box"]')!;
    const unit = box.querySelector('[data-slot="input-suffix"]')!;
    expect(unit.textContent).toBe("EUR");
    // After the value in the box, not a second control.
    expect(
      input.compareDocumentPosition(unit) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(unit.querySelector("input, button")).toBeNull();
    // Field's wiring reaches the input; the unit describes it after
    // Field's own lines ("1000, EUR").
    const label = document.querySelector("label")!;
    expect(label.htmlFor).toBe(input.id);
    const described = input.getAttribute("aria-describedby")!.split(" ");
    expect(
      described.map((id) => document.getElementById(id)?.textContent),
    ).toEqual(["Per month.", "EUR"]);
    expect(input.inputMode).toBe("decimal");
  });

  it("without a suffix it is the plain input, no box around it", () => {
    const html = renderToStaticMarkup(<Input defaultValue="1000" />);
    expect(html).toMatch(/^<input/);
    expect(html).not.toContain("input-box");
  });
});
