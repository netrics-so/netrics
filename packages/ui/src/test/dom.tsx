import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { expect } from "vitest";

/*
 * For tests in a DOM (files that start with `// @vitest-environment
 * jsdom`): Base UI renders popups, menus and dialogs into a portal on the
 * client only, so their static markup is empty. Not part of the package
 * (outside components and lib).
 */

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

/** Lets effects, timers and Base UI's open transitions run. */
export async function settle(ms = 0): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}

/**
 * Waits until `condition` holds, checking every 10 ms inside act (so
 * effects, timers and transitions run); throws after `timeoutMs` with
 * the condition's source, so the failure says what never happened.
 */
export async function waitFor(
  condition: () => boolean,
  timeoutMs = 1000,
): Promise<void> {
  const until = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > until)
      throw new Error(
        `waitFor: still false after ${timeoutMs} ms: ${condition.toString()}`,
      );
    await settle(10);
  }
}

const mounted = new Set<() => Promise<void>>();

/** Unmounts everything mount() rendered and empties the body (afterEach). */
export async function cleanup(): Promise<void> {
  for (const unmount of [...mounted]) await unmount();
  document.body.innerHTML = "";
}

/** Renders `ui` into a container in document.body. */
export async function mount(ui: ReactNode) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const unmount = async () => {
    mounted.delete(unmount);
    await act(async () => root.unmount());
    container.remove();
  };
  mounted.add(unmount);
  await act(async () => root.render(ui));
  await settle();
  return {
    container,
    async rerender(next: ReactNode) {
      await act(async () => root.render(next));
      await settle();
    },
    unmount,
  };
}

/** A key pressed on `target` (default: the focused element), bubbling. */
export async function press(
  key: string,
  init: KeyboardEventInit = {},
  target: Element | null = document.activeElement,
): Promise<KeyboardEvent> {
  const event = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  await act(async () => {
    (target ?? document.body).dispatchEvent(event);
  });
  await settle();
  return event;
}

/** A click on `target`. */
export async function click(target: Element): Promise<void> {
  await act(async () => {
    (target as HTMLElement).click();
  });
  await settle();
}

/** Keyboard focus, as a browser reports it to Base UI's tooltip. */
export async function keyboardFocus(element: HTMLElement): Promise<void> {
  await act(async () => {
    element.focus();
    element.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
  });
  await settle(20);
}

/**
 * A control disabled with a reason: aria-disabled, not the disabled
 * attribute, so it still takes the focus (a disabled button or a span
 * without tabindex would not); described by the reason, which shows as a
 * tooltip on keyboard focus.
 */
export async function expectDisabledWithReason(
  control: HTMLElement,
  reason: string,
): Promise<void> {
  expect(control.getAttribute("aria-disabled")).toBe("true");
  expect(control.hasAttribute("disabled")).toBe(false);
  const ids = (control.getAttribute("aria-describedby") ?? "").split(" ");
  const texts = ids.map((id) => document.getElementById(id)?.textContent);
  expect(texts).toContain(reason);
  await keyboardFocus(control);
  expect(document.activeElement).toBe(control);
  await waitFor(
    () =>
      document
        .querySelector('[data-slot="tooltip-content"]')
        ?.textContent?.includes(reason) === true,
  );
}
