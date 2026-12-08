import { useId, type ReactNode } from "react";

import { Icon } from "./icon";

/*
 * The help and error lines under a form control, shared by Field and the
 * group controls that cannot sit in a Field (RadioGroup,
 * SegmentedControl). Server-safe: useId only.
 *
 * - With an error, the error takes the help line's place (mockup) and is
 *   the only description; the error text should say how to fix the value.
 * - The error line is a polite live region that is always in the DOM and
 *   in the accessibility tree, also while empty: an error that appears
 *   later is then a text change inside an existing region, which screen
 *   readers announce. Empty, it is taken out of the layout (absolute, no
 *   size), not hidden. An error present on load is read with the control
 *   through aria-describedby.
 * - The error starts with an icon, so it does not rely on colour.
 */

export type FieldMessageProps = {
  /** One line saying what the value is for. */
  description?: string;
  /** What is wrong and how to fix it; replaces the help line while set. */
  error?: string;
};

export type FieldMessages = {
  /** The control's aria-describedby: its own ids, then help or error. */
  describedBy: string | undefined;
  /** True while there is an error (aria-invalid). */
  invalid: boolean;
  /** The help and error lines, to render under the control. */
  messages: ReactNode;
};

export function useFieldMessages(
  { description, error }: FieldMessageProps,
  ownDescribedBy?: string,
): FieldMessages {
  const base = useId();
  const helpId = `${base}help`;
  const errorId = `${base}error`;
  const invalid = Boolean(error);
  const describedBy =
    [ownDescribedBy, invalid ? errorId : description ? helpId : null]
      .filter(Boolean)
      .join(" ") || undefined;
  const messages = (
    <>
      {description && !invalid ? (
        <p
          id={helpId}
          data-slot="field-help"
          className="m-0 text-xs leading-4 break-words hyphens-auto text-ink-muted"
        >
          {description}
        </p>
      ) : null}
      <p
        id={errorId}
        data-slot="field-error"
        aria-live="polite"
        className="m-0 flex items-start gap-1.5 text-xs leading-4 font-[540] break-words hyphens-auto text-bad empty:absolute"
      >
        {invalid ? (
          <>
            <Icon name="error" size={14} className="mt-px shrink-0" />
            <span className="min-w-0">{error}</span>
          </>
        ) : null}
      </p>
    </>
  );
  return { describedBy, invalid, messages };
}
