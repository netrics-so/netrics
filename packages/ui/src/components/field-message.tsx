import { useId, type ReactNode } from "react";

import { InlineMessage } from "./inline-message";

/*
 * The parts every labelled control shares: the label's look and its
 * "optional" marker, and the description and error lines under the
 * control. Field, FieldGroup and the group controls that cannot sit in a
 * Field (RadioGroup, SegmentedControl, CardOptionGroup) use them.
 * Internal to the package (package.json does not export this file): a
 * page that needs another form of field gets it from Field's props
 * (`labelHidden`, `actions`). Server-safe: useId only.
 *
 * - With an error, the error takes the description's place (mockup) and is
 *   shown and linked in its place; the error text should say how to fix the value.
 *   With `keepDescription` the description stays (a count, a format the
 *   error refers to) and the error follows it; both describe the control.
 * - The error line is a polite live region that is always in the DOM and
 *   in the accessibility tree, also while empty: an error that appears
 *   later is then a text change inside an existing region, which screen
 *   readers announce. Empty, it is taken out of the layout (absolute, no
 *   size), not hidden. An error present on load is read with the control
 *   through aria-describedby.
 * - The error and the warning are InlineMessages ("bad", "warn"): one
 *   look for a message under a field and one anywhere else, each with
 *   its icon, so it does not rely on colour.
 * - A warning (Field, ColorField) is drawn like the error, in the warning
 *   tone and the same live line, without aria-invalid: the value is
 *   usable, but worth a look. An error wins when both are set.
 */

/**
 * The label's look: 13 px, semibold ink, wrapping long words (Field's
 * label, FieldGroup's legend, a group control's label).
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

export type FieldMessageProps = {
  /** One line saying what the value is for. */
  description?: string;
  /**
   * What is wrong and how to fix it; replaces the description while set
   * (with `keepDescription`, follows it).
   */
  error?: string;
  /**
   * What is worth a look though the value is usable ("3.4:1: hard to read
   * on a TV"): in the error's place and the warning tone, without
   * aria-invalid. An error wins.
   */
  warning?: string;
  /**
   * The description stays beside an error, which comes after it: a
   * count ("523/500 characters") or a format the error refers to.
   */
  keepDescription?: boolean;
  /**
   * The error's language when it is not the page's (a provider's English
   * words in a German page): `lang` on the error text, so a screen reader
   * reads it in that language.
   */
  errorLang?: string;
};

export type FieldMessages = {
  /** The control's aria-describedby: its own ids, then description or error. */
  describedBy: string | undefined;
  /** True while there is an error (aria-invalid); a warning is not one. */
  invalid: boolean;
  /** The description and error lines, to render under the control. */
  messages: ReactNode;
};

export function useFieldMessages(
  {
    description,
    error,
    warning,
    errorLang,
    keepDescription = false,
  }: FieldMessageProps,
  ownDescribedBy?: string,
): FieldMessages {
  const base = useId();
  const descriptionId = `${base}description`;
  const errorId = `${base}error`;
  const invalid = Boolean(error);
  // The error, else the warning: one message in the live line.
  const message = error || warning || undefined;
  const showDescription = Boolean(description) && (!message || keepDescription);
  const describedBy =
    [
      ownDescribedBy,
      showDescription ? descriptionId : null,
      message ? errorId : null,
    ]
      .filter(Boolean)
      .join(" ") || undefined;
  const messages = (
    <>
      {showDescription ? (
        <p
          id={descriptionId}
          data-slot="field-description"
          className="m-0 text-xs leading-4 break-words hyphens-auto text-ink-muted"
        >
          {description}
        </p>
      ) : null}
      {/* Always in the tree, also while empty (out of the layout): a
          message that comes later is a change inside an existing live
          region, which screen readers announce. */}
      <p
        id={errorId}
        data-slot={invalid || !message ? "field-error" : "field-warning"}
        aria-live="polite"
        className="m-0 empty:absolute"
      >
        {invalid && error ? (
          <InlineMessage tone="bad" {...(errorLang ? { lang: errorLang } : {})}>
            {error}
          </InlineMessage>
        ) : warning ? (
          <InlineMessage tone="warn">{warning}</InlineMessage>
        ) : null}
      </p>
    </>
  );
  return { describedBy, invalid, messages };
}
