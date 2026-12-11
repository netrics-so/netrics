import {
  Children,
  cloneElement,
  isValidElement,
  useId,
  type ReactElement,
} from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

import { useFieldMessages } from "./field-message";

type ControlProps = {
  id?: string;
  disabled?: boolean;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean | "true" | "false" | "grammar" | "spelling";
};

/**
 * The label's look, shared by Field and FieldGroup (its legend): 13 px,
 * semibold ink, wrapping long words.
 */
export const FIELD_LABEL =
  "text-[13px] leading-5 font-[560] break-words hyphens-auto text-ink";

/** The quiet "optional" after a label (Field, FieldGroup). */
export function OptionalMarker({ label }: { label?: string | undefined }) {
  return label ? (
    <>
      {" "}
      <span className="ml-0.5 font-normal text-ink-muted">{label}</span>
    </>
  ) : null;
}

export type FieldProps = {
  /** The visible label; it names the control. */
  label: string;
  /** A quiet marker after the label, e.g. "optional". */
  optionalLabel?: string;
  /** One line under the control saying what the value is for. */
  description?: string;
  /** What is wrong and how to fix it; replaces the description while set. */
  error?: string;
  /** The error's language when it is not the page's (`lang` on its text). */
  errorLang?: string;
  /** The single control: Input, Textarea, Select or anything taking id. */
  children: ReactElement<ControlProps>;
  className?: string;
} & NativeAttributes;

/**
 * A labelled form control (mockup .field): label, optional marker, the
 * control, and a description or error line under it. It wires the control:
 *
 * - `id`: the child's own id if it has one, otherwise a generated one
 *   (useId, the same on server and client). The <label for> points at it,
 *   so clicking the label focuses the control and names it.
 * - `aria-describedby`: the child's own ids first, then the description, or
 *   the error while there is one. With both description and error, only the error
 *   is shown and linked (the mockup puts the error in the description); the
 *   error text should say how to fix the value.
 * - `aria-invalid="true"` while there is an error, else the child's own.
 *
 * The description and error lines come from useFieldMessages (field-message.tsx,
 * shared with RadioGroup and SegmentedControl): the error line is a polite
 * live region that is always in the accessibility tree, with an icon so
 * the error does not rely on colour. A disabled control dims its label.
 *
 * TypeScript cannot check that the child takes id / aria-describedby /
 * aria-invalid: every JSX expression has the type JSX.Element
 * (ReactElement<any>), whatever component it renders.
 *
 * A server component: no client JavaScript of its own.
 */
export function Field({
  label,
  optionalLabel,
  description,
  error,
  errorLang,
  children,
  className,
  ...native
}: FieldProps) {
  const base = useId();
  const child = Children.only(children);
  if (!isValidElement<ControlProps>(child))
    throw new Error("Field needs a single control element as its child.");

  const id = child.props.id ?? `${base}control`;
  const { describedBy, invalid, messages } = useFieldMessages(
    { description, error, ...(errorLang ? { errorLang } : {}) },
    child.props["aria-describedby"],
  );
  const disabled = Boolean(child.props.disabled);

  const control = cloneElement(child, {
    id,
    "aria-describedby": describedBy,
    "aria-invalid": invalid ? true : child.props["aria-invalid"],
  });

  return (
    <div
      {...native}
      data-slot="field"
      data-invalid={invalid || undefined}
      data-disabled={disabled || undefined}
      className={cn("flex min-w-0 flex-col gap-1.5", className)}
    >
      <label
        htmlFor={id}
        className={cn(
          FIELD_LABEL,
          // Dims with its control, like the other rows (opacity .45).
          disabled && "opacity-45",
        )}
      >
        {label}
        <OptionalMarker label={optionalLabel} />
      </label>
      {control}
      {messages}
    </div>
  );
}
