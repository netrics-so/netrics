// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { cleanup, mount } from "../test/dom";

import { Field } from "./field";
import { PasswordInput } from "./password-input";

/* An obviously fake test value. */
const FAKE_PASSWORD = "not-a-real-password-0000";

afterEach(cleanup);

const input = () => document.getElementById("password") as HTMLInputElement;
const toggle = () =>
  document.querySelector<HTMLButtonElement>(
    '[data-slot="password-reveal"] button',
  )!;

async function click(element: HTMLElement) {
  await act(async () => element.click());
}

async function focus(element: HTMLElement) {
  await act(async () => element.focus());
}

describe("PasswordInput", () => {
  it("is type password until the toggle is pressed", async () => {
    await mount(
      <PasswordInput
        id="password"
        aria-label="Password"
        autoComplete="current-password"
        revealLabel="Show password"
        defaultValue={FAKE_PASSWORD}
      />,
    );
    expect(input().type).toBe("password");
    await click(toggle());
    expect(input().type).toBe("text");
    await click(toggle());
    expect(input().type).toBe("password");
    // Never a spelling service's text, shown or not.
    expect(input().getAttribute("spellcheck")).toBe("false");
    expect(input().getAttribute("autocorrect")).toBe("off");
    expect(input().getAttribute("autocapitalize")).toBe("off");
  });

  it("the toggle is named by revealLabel and aria-pressed follows", async () => {
    await mount(
      <PasswordInput
        id="password"
        aria-label="Passwort"
        autoComplete="new-password"
        revealLabel="Passwort anzeigen"
      />,
    );
    expect(toggle().getAttribute("aria-label")).toBe("Passwort anzeigen");
    expect(toggle().getAttribute("aria-pressed")).toBe("false");
    expect(toggle().getAttribute("aria-controls")).toBe("password");
    // A button that never submits its form.
    expect(toggle().type).toBe("button");
    await click(toggle());
    expect(toggle().getAttribute("aria-label")).toBe("Passwort anzeigen");
    expect(toggle().getAttribute("aria-pressed")).toBe("true");
  });

  it("the toggle does not submit the form and a pointer press keeps the focus in the input", async () => {
    const submit = vi.fn((event: SubmitEvent) => event.preventDefault());
    const { container } = await mount(
      <form>
        <PasswordInput
          id="password"
          aria-label="Password"
          autoComplete="current-password"
          revealLabel="Show password"
        />
      </form>,
    );
    container.querySelector("form")!.addEventListener("submit", submit);
    await focus(input());
    const press = new MouseEvent("mousedown", {
      bubbles: true,
      cancelable: true,
    });
    await act(async () => toggle().dispatchEvent(press));
    expect(press.defaultPrevented).toBe(true);
    await click(toggle());
    expect(submit).not.toHaveBeenCalled();
    expect(input().type).toBe("text");
  });

  it("blur hides the text again", async () => {
    await mount(
      <>
        <PasswordInput
          id="password"
          aria-label="Password"
          autoComplete="current-password"
          revealLabel="Show password"
        />
        <button type="button" id="next">
          Next
        </button>
      </>,
    );
    await focus(input());
    await click(toggle());
    expect(input().type).toBe("text");
    // The focus moving to the field's own toggle keeps it shown.
    await focus(toggle());
    expect(input().type).toBe("text");
    await focus(input());
    expect(input().type).toBe("text");
    // Leaving the field hides it.
    await focus(document.getElementById("next")!);
    expect(input().type).toBe("password");
    expect(toggle().getAttribute("aria-pressed")).toBe("false");
  });

  it("shown from outside the field, the focus moves into it, so leaving hides it again", async () => {
    await mount(
      <>
        <input id="email" aria-label="Email" />
        <PasswordInput
          id="password"
          aria-label="Password"
          autoComplete="current-password"
          revealLabel="Show password"
          defaultValue={FAKE_PASSWORD}
        />
      </>,
    );
    const email = document.getElementById("email")!;
    // A password manager filled the field; the focus is still in Email.
    await focus(email);
    await click(toggle());
    expect(input().type).toBe("text");
    expect(document.activeElement).toBe(input());
    // The caret at the end.
    expect(input().selectionStart).toBe(FAKE_PASSWORD.length);
    expect(input().selectionEnd).toBe(FAKE_PASSWORD.length);
    await focus(email);
    expect(input().type).toBe("password");
    // With the focus on nothing at all, the same.
    await act(async () => (document.activeElement as HTMLElement).blur());
    await click(toggle());
    expect(document.activeElement).toBe(input());
    // Hiding from inside leaves the focus where it is.
    await focus(toggle());
    await click(toggle());
    expect(input().type).toBe("password");
    expect(document.activeElement).toBe(toggle());
  });

  it("submitting the surrounding form hides it again", async () => {
    const { container } = await mount(
      <form onSubmit={(event) => event.preventDefault()}>
        <PasswordInput
          id="password"
          aria-label="Password"
          autoComplete="current-password"
          revealLabel="Show password"
        />
      </form>,
    );
    await click(toggle());
    expect(input().type).toBe("text");
    const form = container.querySelector("form")!;
    await act(async () => form.requestSubmit());
    expect(input().type).toBe("password");
    // And a reset.
    await click(toggle());
    await act(async () => form.reset());
    expect(input().type).toBe("password");
  });

  it.each(["current-password", "new-password", "off"] as const)(
    "autoComplete reaches the input (%s)",
    async (value) => {
      await mount(
        <PasswordInput
          id="password"
          aria-label="Password"
          autoComplete={value}
          revealLabel="Show password"
        />,
      );
      expect(input().getAttribute("autocomplete")).toBe(value);
      // And stays when shown.
      await click(toggle());
      expect(input().getAttribute("autocomplete")).toBe(value);
    },
  );

  it("the toggle comes after the input in the tab order", async () => {
    await mount(
      <PasswordInput
        id="password"
        aria-label="Password"
        autoComplete="current-password"
        revealLabel="Show password"
      />,
    );
    const order = [
      ...document.querySelectorAll<HTMLElement>("input, button"),
    ].filter((element) => element.tabIndex >= 0);
    expect(order).toEqual([input(), toggle()]);
  });

  it("a controlled value is never rendered in an attribute other than value", async () => {
    function Controlled() {
      const [value, setValue] = useState(FAKE_PASSWORD);
      return (
        <PasswordInput
          id="password"
          aria-label="Password"
          autoComplete="new-password"
          revealLabel="Show password"
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
      );
    }
    const { container } = await mount(<Controlled />);
    const check = () => {
      for (const element of container.querySelectorAll("*"))
        for (const attribute of element.attributes)
          if (attribute.name !== "value")
            expect(attribute.value, attribute.name).not.toContain(
              FAKE_PASSWORD,
            );
      expect(container.textContent).not.toContain(FAKE_PASSWORD);
    };
    check();
    await click(toggle());
    check();
    expect(input().value).toBe(FAKE_PASSWORD);
  });

  it("native attributes, Field's wiring and disabled reach the input", async () => {
    await mount(
      <Field label="Password" error="Wrong password." description="d">
        <PasswordInput
          id="password"
          name="password"
          data-testid="password-field"
          aria-describedby="extra"
          autoComplete="current-password"
          revealLabel="Show password"
          disabled
        />
      </Field>,
    );
    const field = input();
    expect(field.getAttribute("data-testid")).toBe("password-field");
    expect(field.name).toBe("password");
    expect(field.getAttribute("aria-invalid")).toBe("true");
    expect(field.getAttribute("aria-describedby")).toMatch(/^extra \S+$/);
    expect(document.querySelector("label")!.htmlFor).toBe("password");
    expect(field.disabled).toBe(true);
    expect(toggle().disabled).toBe(true);
  });
});
