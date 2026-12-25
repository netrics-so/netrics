import { act } from "react";

/*
 * For the rail's tests in a DOM (`// @vitest-environment jsdom`): waiting
 * inside act, keys, clicks and keyboard focus as a browser reports them
 * to Base UI (its tooltips open on keyboard focus). Menus, popovers and
 * tooltips render into a portal: query document.body.
 */

/** Lets effects, timers and Base UI's transitions run. */
export async function settle(ms = 0): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}

/** Waits until `condition` holds; throws with its source after 1 s. */
export async function waitFor(condition: () => boolean): Promise<void> {
  const until = Date.now() + 1000;
  while (!condition()) {
    if (Date.now() > until)
      throw new Error(`waitFor: still false: ${condition.toString()}`);
    await settle(10);
  }
}

/** A key pressed on `target` (default: the focused element). */
export async function press(
  key: string,
  init: KeyboardEventInit = {},
  target: Element | null = document.activeElement,
): Promise<void> {
  await act(async () => {
    (target ?? document.body).dispatchEvent(
      new KeyboardEvent("keydown", {
        key,
        bubbles: true,
        cancelable: true,
        ...init,
      }),
    );
  });
  await settle();
}

export async function click(target: Element): Promise<void> {
  await act(async () => (target as HTMLElement).click());
  await settle(20);
}

/** Keyboard focus, as a browser reports it (focus, then focusin). */
export async function keyboardFocus(element: HTMLElement): Promise<void> {
  await act(async () => {
    element.focus();
    element.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
  });
  await settle(20);
}

/** The texts of the elements an element's aria-describedby names. */
export function descriptions(element: Element): string[] {
  return (element.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent ?? "");
}

/** The tooltip's text, while one shows. */
export function tooltipText(): string | null {
  return (
    document.querySelector('[data-slot="tooltip-content"]')?.textContent ?? null
  );
}

/** A button by its accessible name (aria-label), anywhere in the body. */
export function buttonNamed(name: string): HTMLElement | null {
  return (
    [...document.querySelectorAll<HTMLElement>("button")].find(
      (button) => button.getAttribute("aria-label") === name,
    ) ?? null
  );
}

/** A menu item by its text. */
export function menuItem(name: string): HTMLElement | null {
  return (
    [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
      (item) => item.textContent === name,
    ) ?? null
  );
}

/** jsdom lacks these; the frame's parts and Truncate measure with them. */
export function stubLayout(): void {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
}
