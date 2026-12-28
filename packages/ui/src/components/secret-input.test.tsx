// @vitest-environment jsdom
import { act, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { cleanup, mount, settle } from "../test/dom";

import { Field } from "./field";
import { SecretInput, SecretTextarea } from "./secret-input";

/*
 * Every value here is an obviously fake test value: no real key format
 * with real entropy.
 */
const FAKE_KEY = "sk_test_fake_0000";
const FAKE_PEM =
  "-----BEGIN PRIVATE KEY-----\nTEST-KEY-NOT-A-REAL-KEY\n-----END PRIVATE KEY-----";

afterEach(async () => {
  vi.unstubAllGlobals();
  await cleanup();
});

/** A browser that masks text (`-webkit-text-security`) or not; jsdom has no CSS.supports. */
const maskSupported = (supported: boolean) =>
  vi.stubGlobal("CSS", { supports: () => supported });

const input = () => document.getElementById("token") as HTMLInputElement;
const area = () => document.getElementById("key") as HTMLTextAreaElement;
const toggle = () =>
  document.querySelector<HTMLButtonElement>(
    '[data-slot="secret-reveal"] button',
  );

async function fire(target: Element, type: string): Promise<Event> {
  const event = new Event(type, { bubbles: true, cancelable: true });
  await act(async () => target.dispatchEvent(event));
  return event;
}

describe("SecretInput", () => {
  it("is masked but no password field: no password manager saves, generates or fills it", async () => {
    maskSupported(true);
    await mount(
      <SecretInput id="token" aria-label="Token" revealLabel="Show token" />,
    );
    // Not type=password: browsers' managers key on it to offer, generate
    // and save; an API token is not this site's password.
    expect(input().type).toBe("text");
    expect(input().getAttribute("autocomplete")).toBe("off");
    expect(input().getAttribute("spellcheck")).toBe("false");
    expect(input().getAttribute("autocapitalize")).toBe("off");
    expect(input().getAttribute("data-1p-ignore")).toBe("true");
    expect(input().getAttribute("data-lpignore")).toBe("true");
    expect(input().getAttribute("data-bwignore")).toBe("true");
    expect(input().getAttribute("data-form-type")).toBe("other");
    // Shown as dots (Chrome, Safari, Firefox 114+).
    expect(input().className).toContain("[-webkit-text-security:disc]");
    expect(input().getAttribute("data-masked")).toBe("true");
    // No name a manager reads as a credential.
    expect(input().name).not.toMatch(/pass|user|login|email/i);
    // Its own look: the input's 44 px field, room for the toggle at its end.
    expect(input().getAttribute("data-slot")).toBe("input");
    expect(input().className).toContain("h-11");
  });

  it("keeps the caller's attributes (Field's ids, test ids)", async () => {
    await mount(
      <SecretInput
        id="token"
        aria-describedby="help"
        data-testid="secret"
        revealLabel="Show token"
      />,
    );
    expect(input().getAttribute("aria-describedby")).toBe("help");
    expect(input().getAttribute("data-testid")).toBe("secret");
  });

  it("is named and described by its Field", async () => {
    await mount(
      <Field label="API key" description="From the provider." error="Revoked.">
        <SecretInput id="token" revealLabel="Show API key" />
      </Field>,
    );
    const label = document.querySelector("label")!;
    expect(label.htmlFor).toBe("token");
    expect(input().getAttribute("aria-invalid")).toBe("true");
    expect(input().getAttribute("aria-describedby")).toBeTruthy();
  });

  it("lets nothing copy or cut the masked value; pasting stays", async () => {
    await mount(
      <SecretInput
        id="token"
        aria-label="Token"
        defaultValue={FAKE_KEY}
        revealLabel="Show token"
      />,
    );
    for (const type of ["copy", "cut"])
      expect((await fire(input(), type)).defaultPrevented, type).toBe(true);
    expect((await fire(input(), "paste")).defaultPrevented).toBe(false);
  });

  it("lets nothing drag the masked value out either; shown, it may be dragged", async () => {
    maskSupported(true);
    await mount(
      <SecretInput
        id="token"
        aria-label="Token"
        defaultValue={FAKE_KEY}
        revealLabel="Show token"
      />,
    );
    expect((await fire(input(), "dragstart")).defaultPrevented).toBe(true);
    await act(async () => toggle()!.click());
    expect((await fire(input(), "dragstart")).defaultPrevented).toBe(false);
  });

  it("opts out of grammar extensions", async () => {
    await mount(
      <SecretInput id="token" aria-label="Token" revealLabel="Show token" />,
    );
    expect(input().getAttribute("data-gramm")).toBe("false");
    expect(input().getAttribute("data-gramm_editor")).toBe("false");
    expect(input().getAttribute("data-enable-grammarly")).toBe("false");
    expect(input().getAttribute("autocorrect")).toBe("off");
  });

  it("falls back to a password field where the mask is not supported", async () => {
    maskSupported(false);
    await mount(
      <SecretInput id="token" aria-label="Token" revealLabel="Show token" />,
    );
    // Never clear text: the password manager may act there, accepted.
    expect(input().type).toBe("password");
    expect(input().className).not.toContain("text-security");
  });

  it("stays a masked text field where the mask is supported", async () => {
    maskSupported(true);
    await mount(
      <SecretInput id="token" aria-label="Token" revealLabel="Show token" />,
    );
    expect(input().type).toBe("text");
  });

  it("renders masked on the server, with no value it was not given", () => {
    const html = renderToStaticMarkup(
      <SecretInput id="token" aria-label="Token" revealLabel="Show token" />,
    );
    expect(html).toContain("[-webkit-text-security:disc]");
    expect(html).toContain('type="text"');
    expect(html).not.toContain("value=");
    expect(html).toContain('aria-pressed="false"');
  });
});

describe("SecretInput, show and hide", () => {
  it("a toggle named by revealLabel shows the value and hides it again", async () => {
    maskSupported(true);
    await mount(
      <SecretInput
        id="token"
        aria-label="Token"
        defaultValue={FAKE_KEY}
        revealLabel="Show token"
      />,
    );
    const button = toggle()!;
    expect(button.getAttribute("aria-label")).toBe("Show token");
    expect(button.getAttribute("aria-pressed")).toBe("false");
    expect(button.getAttribute("aria-controls")).toBe("token");
    expect(button.type).toBe("button");
    // Never the value in a tooltip or title.
    expect(button.getAttribute("title")).toBeNull();
    expect(document.body.innerHTML).not.toContain(`title="${FAKE_KEY}`);

    await act(async () => button.click());
    expect(button.getAttribute("aria-pressed")).toBe("true");
    // The same name: the state is aria-pressed, not a changed label.
    expect(button.getAttribute("aria-label")).toBe("Show token");
    expect(input().className).not.toContain("text-security");
    expect(input().getAttribute("data-masked")).toBeNull();
    // A shown value may be copied, as any text the user can read.
    expect((await fire(input(), "copy")).defaultPrevented).toBe(false);

    await act(async () => button.click());
    expect(button.getAttribute("aria-pressed")).toBe("false");
    expect(input().className).toContain("[-webkit-text-security:disc]");
    expect((await fire(input(), "copy")).defaultPrevented).toBe(true);
  });

  it("hides the value again when the focus leaves the field and its toggle", async () => {
    maskSupported(true);
    await mount(
      <>
        <SecretInput
          id="token"
          aria-label="Token"
          defaultValue={FAKE_KEY}
          revealLabel="Show token"
        />
        <input id="next" aria-label="Next field" />
      </>,
    );
    input().focus();
    await act(async () => toggle()!.click());
    expect(toggle()!.getAttribute("aria-pressed")).toBe("true");
    // From the field to its toggle and back: still shown.
    await act(async () => toggle()!.focus());
    await act(async () => input().focus());
    expect(toggle()!.getAttribute("aria-pressed")).toBe("true");
    // To another field: masked again.
    await act(async () => document.getElementById("next")!.focus());
    expect(toggle()!.getAttribute("aria-pressed")).toBe("false");
    expect(input().getAttribute("data-masked")).toBe("true");
  });

  it("where the mask is missing, showing turns the password field into text", async () => {
    maskSupported(false);
    await mount(
      <SecretInput id="token" aria-label="Token" revealLabel="Show token" />,
    );
    expect(input().type).toBe("password");
    await act(async () => toggle()!.click());
    expect(input().type).toBe("text");
    await act(async () => toggle()!.click());
    expect(input().type).toBe("password");
  });

  it("hides the value again once the field is emptied (controlled)", async () => {
    maskSupported(true);
    function Controlled() {
      const [value, setValue] = useState(FAKE_KEY);
      return (
        <>
          <SecretInput
            id="token"
            aria-label="Token"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            revealLabel="Show token"
          />
          <button type="button" id="clear" onClick={() => setValue("")}>
            Clear
          </button>
        </>
      );
    }
    await mount(<Controlled />);
    await act(async () => toggle()!.click());
    expect(toggle()!.getAttribute("aria-pressed")).toBe("true");
    await act(async () => document.getElementById("clear")!.click());
    expect(toggle()!.getAttribute("aria-pressed")).toBe("false");
    expect(input().className).toContain("[-webkit-text-security:disc]");
  });

  it("hides the value again once the user empties it (uncontrolled)", async () => {
    maskSupported(true);
    await mount(
      <SecretInput
        id="token"
        aria-label="Token"
        defaultValue={FAKE_KEY}
        revealLabel="Show token"
      />,
    );
    await act(async () => toggle()!.click());
    input().value = "";
    await fire(input(), "input");
    expect(toggle()!.getAttribute("aria-pressed")).toBe("false");
  });

  it("hides the value again when its form resets", async () => {
    maskSupported(true);
    await mount(
      <form id="form">
        <SecretInput
          id="token"
          aria-label="Token"
          defaultValue={FAKE_KEY}
          revealLabel="Show token"
        />
      </form>,
    );
    await act(async () => toggle()!.click());
    expect(toggle()!.getAttribute("aria-pressed")).toBe("true");
    await act(async () =>
      (document.getElementById("form") as HTMLFormElement).reset(),
    );
    await settle();
    expect(toggle()!.getAttribute("aria-pressed")).toBe("false");
  });

  it("the toggle is disabled with its field and never submits the form", async () => {
    const submit = vi.fn((event: Event) => event.preventDefault());
    await mount(
      <form onSubmit={(event) => submit(event.nativeEvent)}>
        <SecretInput
          id="token"
          aria-label="Token"
          disabled
          revealLabel="Show token"
        />
      </form>,
    );
    expect(toggle()!.disabled).toBe(true);
    await act(async () => toggle()!.click());
    expect(submit).not.toHaveBeenCalled();
  });
});

describe("SecretTextarea", () => {
  it("SecretTextarea is never spell-checked and blocks copy and cut", async () => {
    maskSupported(true);
    await mount(
      <SecretTextarea
        id="key"
        aria-label="Private key"
        rows={6}
        defaultValue={FAKE_PEM}
        revealLabel="Show private key"
      />,
    );
    expect(area().tagName).toBe("TEXTAREA");
    expect(area().getAttribute("autocomplete")).toBe("off");
    expect(area().getAttribute("spellcheck")).toBe("false");
    expect(area().getAttribute("autocorrect")).toBe("off");
    expect(area().getAttribute("autocapitalize")).toBe("off");
    expect(area().getAttribute("data-gramm")).toBe("false");
    expect(area().getAttribute("data-1p-ignore")).toBe("true");
    expect(area().className).toContain("[-webkit-text-security:disc]");
    expect(area().rows).toBe(6);
    for (const type of ["copy", "cut"])
      expect((await fire(area(), type)).defaultPrevented, type).toBe(true);
    expect((await fire(area(), "paste")).defaultPrevented).toBe(false);
  });

  it("without the mask SecretTextarea stays a textarea, SecretInput becomes a password field", async () => {
    maskSupported(false);
    await mount(
      <>
        <SecretTextarea
          id="key"
          aria-label="Private key"
          revealLabel="Show private key"
        />
        <SecretInput id="token" aria-label="Token" revealLabel="Show token" />
      </>,
    );
    // No password form of a textarea exists: shown as typed, still out of
    // form history, spell check and grammar extensions.
    expect(area().tagName).toBe("TEXTAREA");
    expect(area().className).not.toContain("text-security");
    expect(area().getAttribute("autocomplete")).toBe("off");
    expect(area().getAttribute("spellcheck")).toBe("false");
    // Nothing to show or hide there: no toggle that would do nothing.
    expect(
      area()
        .closest('[data-slot="secret-textarea"]')!
        .querySelector('[data-slot="secret-reveal"]'),
    ).toBeNull();
    expect(input().type).toBe("password");
  });

  it("SecretTextarea blocks dragging the masked key out and hides it when the focus leaves", async () => {
    maskSupported(true);
    await mount(
      <>
        <SecretTextarea
          id="key"
          aria-label="Private key"
          defaultValue={FAKE_PEM}
          revealLabel="Show private key"
        />
        <input id="next" aria-label="Next field" />
      </>,
    );
    expect((await fire(area(), "dragstart")).defaultPrevented).toBe(true);
    area().focus();
    await act(async () => toggle()!.click());
    expect(toggle()!.getAttribute("aria-pressed")).toBe("true");
    await act(async () => document.getElementById("next")!.focus());
    expect(toggle()!.getAttribute("aria-pressed")).toBe("false");
  });

  it("shows and hides the key with its toggle where it is masked", async () => {
    maskSupported(true);
    await mount(
      <SecretTextarea
        id="key"
        aria-label="Private key"
        defaultValue={FAKE_PEM}
        revealLabel="Show private key"
      />,
    );
    const button = toggle()!;
    expect(button.getAttribute("aria-label")).toBe("Show private key");
    await act(async () => button.click());
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(area().className).not.toContain("text-security");
    expect((await fire(area(), "copy")).defaultPrevented).toBe(false);
    area().value = "";
    await fire(area(), "input");
    expect(button.getAttribute("aria-pressed")).toBe("false");
  });

  it("passes the textarea's own props on (code, Field's ids)", async () => {
    await mount(
      <Field label="Private key">
        <SecretTextarea
          id="key"
          code
          data-testid="pem"
          revealLabel="Show private key"
        />
      </Field>,
    );
    expect(area().getAttribute("data-testid")).toBe("pem");
    expect(area().getAttribute("data-code")).toBe("true");
    expect(area().getAttribute("wrap")).toBe("off");
    expect(document.querySelector("label")!.htmlFor).toBe("key");
  });
});
