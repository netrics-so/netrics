"use client";

import {
  useCallback,
  useEffect,
  useRef,
  type MouseEvent,
  type Ref,
  type RefObject,
} from "react";

import { IconButton } from "./icon-button";

/*
 * The parts the show/hide fields share (SecretInput, SecretTextarea,
 * PasswordInput): the toggle, the ref they hand on, and the listener on
 * their form. Not exported from the package (package.json): a page uses
 * the fields.
 */

/**
 * The field's own element and a callback ref that also feeds the
 * caller's `ref` (a function or an object).
 */
export function useOwnRef<E extends HTMLElement>(
  ref: Ref<E> | undefined,
): [RefObject<E | null>, (node: E | null) => void] {
  const element = useRef<E | null>(null);
  const setRef = useCallback(
    (node: E | null) => {
      element.current = node;
      if (typeof ref === "function") ref(node);
      else if (ref) ref.current = node;
    },
    [ref],
  );
  return [element, setRef];
}

/** Calls `handler` on each of `events` ("submit", "reset") of the element's form. */
export function useFormEvents(
  element: RefObject<HTMLInputElement | HTMLTextAreaElement | null>,
  events: readonly ("submit" | "reset")[],
  handler: () => void,
): void {
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });
  const key = events.join(" ");
  useEffect(() => {
    const form = element.current?.form;
    if (!form) return;
    const run = () => latest.current();
    const names = key.split(" ");
    for (const name of names) form.addEventListener(name, run);
    return () => {
      for (const name of names) form.removeEventListener(name, run);
    };
  }, [element, key]);
}

/**
 * The show/hide toggle: a ghost IconButton (`show` or `hide`), named by
 * `label` in both states, its state `aria-pressed`, controlling the
 * field. `keepFocus`: a pointer press does not move the focus (it stays
 * in the field, with its caret).
 */
export function RevealToggle({
  slot,
  label,
  shown,
  controls,
  disabled,
  keepFocus = false,
  onToggle,
  className,
}: {
  slot: string;
  label: string;
  shown: boolean;
  controls: string | undefined;
  disabled: boolean | undefined;
  keepFocus?: boolean;
  onToggle: () => void;
  className: string;
}) {
  return (
    <span data-slot={slot} className={className}>
      <IconButton
        variant="ghost"
        icon={shown ? "hide" : "show"}
        label={label}
        aria-pressed={shown}
        aria-controls={controls}
        disabled={disabled}
        {...(keepFocus
          ? {
              onMouseDown: (event: MouseEvent<HTMLButtonElement>) =>
                event.preventDefault(),
            }
          : {})}
        onClick={onToggle}
      />
    </span>
  );
}
