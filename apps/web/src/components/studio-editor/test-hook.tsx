import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";

import type { Locale } from "@netrics/domain";

import { WEB_CATALOGS } from "@/lib/i18n/catalogs";
import { I18nProvider } from "@/lib/i18n/client";

/**
 * For the Studio's hook tests (web UI redesign, stage 5, Task 3), in a DOM
 * (`// @vitest-environment jsdom`): renders `hook` with `props` under an
 * I18nProvider; `current()` is its latest answer, `rerender` passes new
 * props, `flush` lets answers and effects settle, `unmount` removes it.
 * `wrap` puts providers (pending edits) around it; `show` renders what
 * of its answer is markup (a question's dialog).
 */
export async function renderHook<P, R>(
  hook: (props: P) => R,
  initial: P,
  {
    locale = "en",
    wrap = (node) => node,
    show = () => null,
  }: {
    locale?: Locale;
    wrap?: (node: ReactNode) => ReactNode;
    show?: (result: R) => ReactNode;
  } = {},
) {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  const results: R[] = [];
  function Probe({ props }: { props: P }) {
    const result = hook(props);
    results.push(result);
    return show(result);
  }
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const render = (props: P) =>
    act(async () =>
      root.render(
        <I18nProvider locale={locale} messages={WEB_CATALOGS[locale]}>
          {wrap(<Probe props={props} />)}
        </I18nProvider>,
      ),
    );
  await render(initial);
  // Effects, focus and Base UI's open transition.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  return {
    current: () => results.at(-1)!,
    rerender: render,
    flush: () =>
      act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      }),
    /**
     * Starts `work` (a call into the hook) inside act and lets what it
     * set off settle; an answer it still waits for (a held-back request,
     * an open question) keeps waiting.
     */
    run: async (work: () => unknown): Promise<void> => {
      await act(async () => {
        void work();
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    },
    unmount: async () => {
      await act(async () => root.unmount());
      container.remove();
    },
  };
}

/** A promise and its resolve and reject, for answers a test holds back. */
export function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (cause: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

/** Answers the open confirmation dialog with the button named `name`. */
export async function answerDialog(name: string) {
  const button = [
    ...document.querySelectorAll<HTMLButtonElement>(
      '[data-slot="modal"] button',
    ),
  ].find((candidate) => candidate.textContent?.trim() === name);
  if (!button) throw new Error(`no dialog button "${name}"`);
  await act(async () => {
    button.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

/** The open confirmation dialog's text, or null when none is open. */
export function dialogText(): string | null {
  return document.querySelector('[data-slot="modal"]')?.textContent ?? null;
}

/**
 * Sets a field's value as a person would (React reads the native setter)
 * and sends the event React listens to: `change` for a select or a check
 * box, `input` otherwise.
 */
export async function setValue(
  element: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement,
  value: string,
) {
  const prototype = Object.getPrototypeOf(element) as object;
  Object.getOwnPropertyDescriptor(prototype, "value")!.set!.call(
    element,
    value,
  );
  await act(async () => {
    element.dispatchEvent(
      new Event(element instanceof HTMLSelectElement ? "change" : "input", {
        bubbles: true,
      }),
    );
  });
}

/** The form control a label names, by its exact text. */
export function byLabel<T extends HTMLElement = HTMLInputElement>(
  text: string,
): T {
  const label = [...document.querySelectorAll("label")].find(
    (entry) => entry.textContent?.trim() === text,
  );
  const control = label?.htmlFor
    ? document.getElementById(label.htmlFor)
    : label?.querySelector("input, select, textarea");
  if (!control) throw new Error(`no control labelled "${text}"`);
  return control as T;
}
