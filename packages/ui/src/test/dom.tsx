import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";

/*
 * For tests in a DOM (files that start with `// @vitest-environment
 * jsdom`): Base UI renders popups, menus and dialogs into a portal on the
 * client only, so their static markup is empty. Not part of the package
 * (outside components, lib and hooks).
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
