// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { EntryBanner } from "./entry-block";
import { useEntryForm, type EntryFailure } from "./use-entry-form";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

/* Obviously fake test values. */
const EMAIL = "dana@example.org";
const PASSWORD = "not-a-real-password-0000";

type Fields = "email" | "password";

function SignIn({
  submit,
}: {
  submit: (data: FormData) => Promise<EntryFailure<Fields> | null>;
}) {
  const form = useEntryForm<Fields>({ submit, clearOnFormError: "password" });
  return (
    <form {...form.formProps}>
      {form.formError ? (
        <EntryBanner message={form.formError} bannerRef={form.bannerRef} />
      ) : null}
      <input
        name="email"
        aria-label="Email"
        defaultValue={EMAIL}
        disabled={form.pending}
        aria-invalid={Boolean(form.fieldError("email")) || undefined}
      />
      <span data-testid="email-error">{form.fieldError("email")}</span>
      <input
        name="password"
        type="password"
        aria-label="Password"
        defaultValue={PASSWORD}
        disabled={form.pending}
      />
      <button type="submit">Sign in</button>
    </form>
  );
}

let root: Root | null = null;
let container: HTMLDivElement;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  container.remove();
  vi.restoreAllMocks();
});

async function render(
  submit: (data: FormData) => Promise<EntryFailure<Fields> | null>,
) {
  root = createRoot(container);
  await act(async () => root!.render(<SignIn submit={submit} />));
}

const field = (name: string) =>
  container.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
const form = () => container.querySelector("form")!;

async function send() {
  await act(async () => {
    form().requestSubmit();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

describe("useEntryForm", () => {
  it("a field failure focuses that field and sets its error", async () => {
    await render(async () => ({
      field: "email",
      message: "Enter an email address.",
    }));
    await send();
    expect(document.activeElement).toBe(field("email"));
    expect(
      container.querySelector('[data-testid="email-error"]')!.textContent,
    ).toBe("Enter an email address.");
    expect(field("email").getAttribute("aria-invalid")).toBe("true");
    // A field failure is not the Banner's, and empties nothing.
    expect(container.querySelector('[data-testid="entry-banner"]')).toBeNull();
    expect(field("password").value).toBe(PASSWORD);
    expect(form().getAttribute("aria-busy")).toBe("false");
    expect(form().noValidate).toBe(true);
  });

  it("a form failure focuses the Banner, empties clearOnFormError and keeps the other fields", async () => {
    await render(async () => ({
      message: "That email and password do not match an account.",
    }));
    await send();
    const banner = container.querySelector<HTMLElement>(
      '[data-testid="entry-banner"]',
    )!;
    expect(banner.getAttribute("role")).toBe("alert");
    expect(banner.tabIndex).toBe(-1);
    expect(banner.textContent).toContain(
      "That email and password do not match an account.",
    );
    expect(document.activeElement).toBe(banner);
    expect(field("password").value).toBe("");
    expect(field("email").value).toBe(EMAIL);
    // Sent again with the same failure: the Banner takes the focus again.
    field("email").focus();
    await send();
    expect(document.activeElement).toBe(
      container.querySelector('[data-testid="entry-banner"]'),
    );
  });

  it("a second submit while pending calls submit once", async () => {
    let finish!: (value: null) => void;
    const submit = vi.fn(
      (data: FormData) =>
        new Promise<EntryFailure<Fields> | null>((resolve) => {
          void data;
          finish = resolve;
        }),
    );
    await render(submit);
    await send();
    expect(form().getAttribute("aria-busy")).toBe("true");
    expect(field("email").disabled).toBe(true);
    await send();
    await send();
    expect(submit).toHaveBeenCalledTimes(1);
    // The values were read before the fields were disabled.
    const data = submit.mock.calls[0]![0];
    expect(data.get("email")).toBe(EMAIL);
    expect(data.get("password")).toBe(PASSWORD);
    // It worked: still pending while the page moves on.
    await act(async () => finish(null));
    expect(form().getAttribute("aria-busy")).toBe("true");
  });

  it("after a failure it can be sent again", async () => {
    const submit = vi.fn(async () => ({ message: "Network." }));
    await render(submit);
    await send();
    await send();
    expect(submit).toHaveBeenCalledTimes(2);
  });

  it("nothing is written to either storage", async () => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    // On the prototype: a spy set on window.localStorage itself would be
    // stored as an item. It sees both storages.
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    await render(async () => ({ message: "Too many attempts." }));
    await send();
    await render(async () => ({ field: "email", message: "Enter one." }));
    await send();
    expect(setItem).not.toHaveBeenCalled();
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });
});
