import { useId, type ReactNode } from "react";

import { Icon } from "./icon";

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
 * - The error starts with an icon, so it does not rely on colour.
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

/**
 * The error line's look (Field's, a Checkbox's): 12 px, the bad colour,
 * an error icon first so it does not rely on colour (FieldErrorText).
 * No automatic hyphenation: a line a person must act on breaks between
 * words ("erstellen", not "erstel-len"); only a word longer than the
 * line breaks inside.
 */
export const FIELD_ERROR =
  "m-0 flex items-start gap-1.5 text-xs leading-4 font-[540] break-words text-bad";

/** The error line's content: the icon, then the text (in `lang` when given). */
export function FieldErrorText({
  error,
  errorLang,
}: {
  error: string;
  errorLang?: string | undefined;
}) {
  return (
    <>
      <Icon name="error" size={14} className="mt-px shrink-0" />
      <span className="min-w-0" {...(errorLang ? { lang: errorLang } : {})}>
        {error}
      </span>
    </>
  );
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
   * The description stays beside an error, which comes after it: a live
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
  /** True while there is an error (aria-invalid). */
  invalid: boolean;
  /** The description and error lines, to render under the control. */
  messages: ReactNode;
};

export function useFieldMessages(
  { description, error, errorLang, keepDescription = false }: FieldMessageProps,
  ownDescribedBy?: string,
): FieldMessages {
  const base = useId();
  const descriptionId = `${base}description`;
  const errorId = `${base}error`;
  const invalid = Boolean(error);
  const showDescription = Boolean(description) && (!invalid || keepDescription);
  const describedBy =
    [
      ownDescribedBy,
      showDescription ? descriptionId : null,
      invalid ? errorId : null,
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
      <p
        id={errorId}
        data-slot="field-error"
        aria-live="polite"
        className={`${FIELD_ERROR} empty:absolute`}
      >
        {invalid && error ? (
          <FieldErrorText error={error} errorLang={errorLang} />
        ) : null}
      </p>
    </>
  );
  return { describedBy, invalid, messages };
}
