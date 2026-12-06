import {
  Children,
  cloneElement,
  isValidElement,
  useId,
  type ReactElement,
} from "react";

import { cn } from "#lib/cn";

import { Icon } from "./icon";

type ControlProps = {
  id?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean | "true" | "false" | "grammar" | "spelling";
};

export type FieldProps = {
  /** The visible label; it names the control. */
  label: string;
  /** A quiet marker after the label, e.g. "optional". */
  optionalLabel?: string;
  /** One line under the control saying what the value is for. */
  help?: string;
  /** What is wrong and how to fix it; replaces the help text while set. */
  error?: string;
  /** The single control: Input, Textarea, Select or anything taking id. */
  children: ReactElement<ControlProps>;
  className?: string;
};

/**
 * A labelled form control (mockup .field): label, optional marker, the
 * control, and a help or error line under it. It wires the control:
 *
 * - `id`: the child's own id if it has one, otherwise a generated one
 *   (useId, the same on server and client). The <label for> points at it,
 *   so clicking the label focuses the control and names it.
 * - `aria-describedby`: the child's own ids first, then the help text, or
 *   the error while there is one. With both help and error, only the error
 *   is shown and linked (the mockup puts the error in the help line); the
 *   error text should say how to fix the value.
 * - `aria-invalid="true"` while there is an error, else the child's own.
 *
 * The error line is a polite live region that is always present, so an
 * error that appears after typing or submitting is announced once; an
 * error already there on page load is read with the control instead of
 * interrupting. It carries an icon, so the error does not rely on colour.
 *
 * A server component: no client JavaScript of its own.
 */
export function Field({
  label,
  optionalLabel,
  help,
  error,
  children,
  className,
}: FieldProps) {
  const base = useId();
  const child = Children.only(children);
  if (!isValidElement<ControlProps>(child))
    throw new Error("Field needs a single control element as its child.");

  const id = child.props.id ?? `${base}control`;
  const helpId = `${base}help`;
  const errorId = `${base}error`;
  const invalid = Boolean(error);
  const describedBy =
    [child.props["aria-describedby"], invalid ? errorId : help ? helpId : null]
      .filter(Boolean)
      .join(" ") || undefined;

  const control = cloneElement(child, {
    id,
    "aria-describedby": describedBy,
    "aria-invalid": invalid ? true : child.props["aria-invalid"],
  });

  return (
    <div
      data-slot="field"
      data-invalid={invalid || undefined}
      className={cn("flex min-w-0 flex-col gap-1.5", className)}
    >
      <label
        htmlFor={id}
        className="text-[13px] leading-5 font-[560] break-words hyphens-auto text-ink"
      >
        {label}
        {optionalLabel ? (
          <>
            {" "}
            <span className="ml-0.5 font-normal text-ink-muted">
              {optionalLabel}
            </span>
          </>
        ) : null}
      </label>
      {control}
      {help && !invalid ? (
        <p
          id={helpId}
          className="m-0 text-xs leading-4 break-words hyphens-auto text-ink-muted"
        >
          {help}
        </p>
      ) : null}
      <p
        id={errorId}
        aria-live="polite"
        className="m-0 flex items-start gap-1.5 text-xs leading-4 font-[540] break-words hyphens-auto text-bad empty:hidden"
      >
        {invalid ? (
          <>
            <Icon name="error" size={14} className="mt-px" />
            <span className="min-w-0">{error}</span>
          </>
        ) : null}
      </p>
    </div>
  );
}
