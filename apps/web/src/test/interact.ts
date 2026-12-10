/*
 * For DOM tests (`// @vitest-environment jsdom`): act as a user on the
 * controls of @netrics/ui. Pair with roles.ts to find them.
 */
import { act } from "react";

import { allByRole } from "./roles";

/** Lets effects, timers and Base UI's transitions run. */
export async function settle(ms = 20): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}

/** Clicks `element` inside act. */
export async function click(element: HTMLElement): Promise<void> {
  await act(async () => element.click());
  await settle();
}

/**
 * Opens a Select (its combobox trigger) and chooses the option named
 * `name`.
 */
export async function choose(
  combobox: HTMLElement,
  name: string | RegExp,
): Promise<void> {
  await click(combobox);
  const option = allByRole("option", name)[0];
  if (!option) {
    const offered = allByRole("option").map((o) => o.textContent);
    throw new Error(
      `choose: no option ${String(name)}; offered: ${offered.join(", ")}`,
    );
  }
  await click(option);
}

/** The option names a Select offers (opens it, reads them, closes it). */
export async function optionsOf(combobox: HTMLElement): Promise<string[]> {
  await click(combobox);
  const names = allByRole("option").map((o) => o.textContent ?? "");
  await act(async () => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
  });
  await settle();
  return names;
}

/** Types `value` into an input or textarea as the browser would. */
export async function typeInto(
  input: HTMLElement,
  value: string,
): Promise<void> {
  const proto =
    input instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
