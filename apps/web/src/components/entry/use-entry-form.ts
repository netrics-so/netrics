"use client";

import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type FormEventHandler,
  type RefObject,
} from "react";

import { useT } from "@/lib/i18n/client";

/*
 * The behaviour every entry form shares (spec "The entry frame",
 * "Behaviour shared by every entry form"): sign in, create account, first
 * setup, password reset, invitation, confirm address, name your
 * workspace. These are pages, not flyouts: no form-flyout lifecycle, no
 * leave guard; one request per submit and the page moves on.
 *
 * - Submitting sets `pending`: the caller disables its fields and puts
 *   its button in the loading state. A second submit while one runs does
 *   nothing (Enter twice, a double click).
 * - A failure that belongs to a field is that Field's `error`
 *   (`fieldError(name)`) and the control with that `name` takes the
 *   focus. One that belongs to no field (wrong email or password, too
 *   many attempts, the network) is `formError`, shown in the one Banner
 *   above the fields (`role="alert"`, `tabIndex={-1}`, `ref={bannerRef}`),
 *   which takes the focus; the field named by `clearOnFormError` (the
 *   password) is emptied, the others keep what was typed.
 * - A `submit` that throws (a bug, an answer nobody expected) ends the
 *   same way as a failure that belongs to no field: the Banner with the
 *   general "Something went wrong. Try again." (authErrors.generic) takes
 *   the focus and `clearOnFormError` is emptied. Nothing of the error
 *   reaches the page or a log: it may hold what was typed.
 * - The form's values are read once, into the FormData handed to
 *   `submit`, and kept nowhere else: never in localStorage,
 *   sessionStorage, the URL or a log.
 *
 * The fields are uncontrolled (`name` and `defaultValue`): the form owns
 * what was typed, and this hook empties `clearOnFormError` on the
 * element itself.
 */

export type EntryFailure<F extends string> =
  { field: F; message: string } | { field?: undefined; message: string };

export type EntryFormOptions<F extends string> = {
  /**
   * Sends the form. Resolves with a failure to show, or null when it
   * worked and `submit` has navigated (the form stays pending until the
   * page is gone), or "done" when it worked and the page stays (it shows
   * the result itself, as the confirm step's "Wrong address?" does): the
   * form is usable again and the last failure goes. Expected failures (a
   * refused password, the network) are returned with their own message,
   * not thrown; a throw shows the general failure (see above).
   */
  submit: (data: FormData) => Promise<EntryFailure<F> | null | "done">;
  /** Emptied after a failure that belongs to no field (the password). */
  clearOnFormError?: F;
};

export type EntryForm<F extends string> = {
  pending: boolean;
  fieldError(field: F): string | undefined;
  formError: string | null;
  bannerRef: RefObject<HTMLDivElement | null>;
  formProps: {
    onSubmit: FormEventHandler<HTMLFormElement>;
    noValidate: true;
    "aria-busy": boolean;
  };
};

type Failure<F extends string> = { failure: EntryFailure<F>; seq: number };

/** The control named `name` in `form`, if it is one element. */
function control(form: HTMLFormElement, name: string): HTMLElement | null {
  const item = form.elements.namedItem(name);
  return item instanceof HTMLElement ? item : null;
}

export function useEntryForm<F extends string>({
  submit,
  clearOnFormError,
}: EntryFormOptions<F>): EntryForm<F> {
  const general = useT("authErrors")("generic");
  const [pending, setPending] = useState(false);
  const [shown, setShown] = useState<Failure<F> | null>(null);
  // A ref as well as the state: two submits in one frame see the first.
  const running = useRef(false);
  const form = useRef<HTMLFormElement | null>(null);
  const bannerRef = useRef<HTMLDivElement | null>(null);

  // After the failure is rendered (the fields enabled again, the Banner
  // drawn): the focus goes to the field or the Banner.
  useLayoutEffect(() => {
    if (!shown) return;
    const { failure } = shown;
    if (failure.field !== undefined) {
      const target = form.current && control(form.current, failure.field);
      target?.focus();
    } else {
      bannerRef.current?.focus();
    }
  }, [shown]);

  const onSubmit = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (running.current) return;
      const element = event.currentTarget;
      form.current = element;
      const data = new FormData(element);
      running.current = true;
      setPending(true);
      let failure: EntryFailure<F> | null | "done";
      try {
        failure = await submit(data);
      } catch {
        // Deliberately not shown or logged: the error may hold a value.
        failure = { message: general };
      }
      if (!failure) return; // It worked; the page moves on.
      if (failure === "done") {
        // It worked and the page stays: usable again, nothing to tell.
        running.current = false;
        setPending(false);
        setShown(null);
        return;
      }
      if (failure.field === undefined && clearOnFormError) {
        const cleared = control(element, clearOnFormError);
        if (cleared instanceof HTMLInputElement) cleared.value = "";
      }
      running.current = false;
      setPending(false);
      setShown((last) => ({ failure, seq: (last?.seq ?? 0) + 1 }));
    },
    [submit, clearOnFormError, general],
  );

  const failure = shown?.failure;
  return {
    pending,
    fieldError: (field) =>
      failure?.field !== undefined && failure.field === field
        ? failure.message
        : undefined,
    formError: failure && failure.field === undefined ? failure.message : null,
    bannerRef,
    formProps: {
      onSubmit: (event) => void onSubmit(event),
      noValidate: true,
      "aria-busy": pending,
    },
  };
}
