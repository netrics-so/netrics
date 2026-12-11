import type { ReactNode } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

import { FIELD_LABEL, OptionalMarker } from "./field";
import { useFieldMessages } from "./field-message";

export type FieldGroupProps = {
  /** The visible name of the group (its legend), in Field's label look. */
  label: string;
  /** A quiet marker after the label, e.g. "optional". */
  optionalLabel?: string;
  /** One line under the label saying what the group is for. */
  description?: string;
  /** What is wrong with the group; replaces the description while set. */
  error?: string;
  /** The error's language when it is not the page's (`lang` on its text). */
  errorLang?: string;
  /**
   * Disables the native controls inside (a disabled fieldset) and dims the
   * label, as Field does; controls of this package take their own
   * `disabled` too.
   */
  disabled?: boolean;
  /**
   * The group's controls. As a function it receives the description or
   * error ids, for a control that should be described by them itself
   * (a button that opens a file picker).
   */
  children: ReactNode | ((describedBy: string | undefined) => ReactNode);
  /** Layout only (margins, width), never the look. */
  className?: string;
} & NativeAttributes;

/**
 * A labelled group of controls: a <fieldset> named by its <legend>, for
 * what one Field cannot hold (a list of entries, a set of checkboxes, a
 * file picker with its buttons). Label, optional marker, description and
 * error look and work as in Field (useFieldMessages): the description or
 * error sits under the label and describes the group (`aria-describedby`),
 * `aria-invalid` while there is an error, the error a polite live region
 * with an icon. Native attributes reach the fieldset.
 *
 * A server component: no client JavaScript of its own.
 */
export function FieldGroup({
  label,
  optionalLabel,
  description,
  error,
  errorLang,
  disabled,
  children,
  className,
  "aria-describedby": ownDescribedBy,
  ...native
}: FieldGroupProps) {
  const { describedBy, invalid, messages } = useFieldMessages(
    {
      ...(description ? { description } : {}),
      ...(error ? { error } : {}),
      ...(errorLang ? { errorLang } : {}),
    },
    ownDescribedBy,
  );
  return (
    <fieldset
      {...native}
      data-slot="field-group"
      data-invalid={invalid || undefined}
      data-disabled={disabled || undefined}
      disabled={disabled}
      aria-describedby={describedBy}
      aria-invalid={invalid || undefined}
      className={cn("m-0 flex min-w-0 flex-col gap-3 border-0 p-0", className)}
    >
      <legend
        data-slot="field-group-label"
        className={cn(
          // No flex item (a fieldset's legend sits apart): its own space
          // under it, as Field's gap.
          "m-0 p-0 pb-1.5",
          FIELD_LABEL,
          disabled && "opacity-45",
        )}
      >
        {label}
        <OptionalMarker label={optionalLabel} />
      </legend>
      {messages}
      {typeof children === "function" ? children(describedBy) : children}
    </fieldset>
  );
}
