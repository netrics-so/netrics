import { cloneElement, useId, type ReactElement, type ReactNode } from "react";

import { oneCallerElement } from "#lib/caller-element";
import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

import { FIELD_LABEL, OptionalMarker, useFieldMessages } from "./field-message";

type ControlProps = {
  id?: string;
  disabled?: boolean;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean | "true" | "false" | "grammar" | "spelling";
};

export type FieldLabelProps = {
  /** The label's text (it may hold a `Verbatim`). */
  label: ReactNode;
  /** A quiet marker after the label, e.g. "optional". */
  optionalLabel?: string | undefined;
  /** The control it labels (a <label for>); without it, a plain text. */
  htmlFor?: string | undefined;
  /** The label's own id, for a group named by it (aria-labelledby). */
  id?: string | undefined;
  /**
   * Not shown, still the control's name (visually hidden): a control in
   * a table row or beside a heading that already says what it is.
   */
  labelHidden?: boolean | undefined;
  /**
   * Controls at the end of the label row (a SegmentedControl that
   * switches how the value is edited); they wrap under the label when the
   * row is too narrow. Not part of the label.
   */
  actions?: ReactNode;
  /** Dims the label with its disabled control. */
  disabled?: boolean | undefined;
};

/**
 * Field's label row: the label in Field's look, its "optional" marker and
 * `actions` at the end. Field renders it; a control that is not one
 * element (a formula with a visual editor beside it) uses it on its own
 * and keeps its look in step with Field's.
 */
export function FieldLabel({
  label,
  optionalLabel,
  htmlFor,
  id,
  labelHidden = false,
  actions,
  disabled = false,
}: FieldLabelProps) {
  const text = (
    <>
      {label}
      <OptionalMarker label={optionalLabel} />
    </>
  );
  const classes = cn(
    FIELD_LABEL,
    // Dims with its control, like the other rows (opacity .45).
    disabled && "opacity-45",
    labelHidden && "sr-only",
  );
  const element = htmlFor ? (
    <label
      id={id}
      htmlFor={htmlFor}
      data-slot="field-label"
      className={classes}
    >
      {text}
    </label>
  ) : (
    <span id={id} data-slot="field-label" className={classes}>
      {text}
    </span>
  );
  if (!actions) return element;
  return (
    <div
      data-slot="field-label-row"
      className={cn(
        "flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2",
        // A hidden label takes no room: the actions keep the row's end.
        labelHidden ? "justify-end" : "justify-between",
      )}
    >
      {element}
      {actions}
    </div>
  );
}

export type FieldProps = {
  /**
   * The visible label; it names the control. Text, or text with a
   * `Verbatim` for a value that must read exactly ("Type
   * <Verbatim>Acme</Verbatim> to confirm").
   */
  label: ReactNode;
  /**
   * The label is not shown but still names the control (visually
   * hidden): a control in a table row whose column already says what it
   * is. The description and error lines stay.
   */
  labelHidden?: boolean;
  /** A quiet marker after the label, e.g. "optional". */
  optionalLabel?: string;
  /**
   * Controls at the end of the label row, such as a SegmentedControl that
   * switches how the value is edited ("Visual | Formula"). They wrap under
   * the label when the row is too narrow.
   */
  actions?: ReactNode;
  /**
   * `actions` stays at the label row's end to the eye but comes after the
   * control in the DOM and the tab order: a link that belongs to the
   * field ("Forgot password?") and must not be the stop between one
   * field and the next. The row is a grid, so the action keeps its place
   * beside the label whatever the order.
   */
  actionsAfterControl?: boolean;
  /** One line under the control saying what the value is for. */
  description?: string;
  /**
   * What is wrong and how to fix it; replaces the description while set,
   * or follows it with `keepDescription`.
   */
  error?: string;
  /**
   * What is worth a look though the value is usable ("3.4:1 on the
   * background: hard to read on a TV"): an InlineMessage in the warning
   * tone, in the error's place and live line, describing the control,
   * without aria-invalid. An error wins when both are set.
   */
  warning?: string;
  /** The description stays beside an error or a warning (a count, a format). */
  keepDescription?: boolean;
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
 * - `aria-invalid="true"` while there is an error, else the child's own;
 *   a `warning` describes the control in the error's place without it.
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
  labelHidden = false,
  optionalLabel,
  actions,
  actionsAfterControl = false,
  description,
  error,
  warning,
  errorLang,
  keepDescription = false,
  children,
  className,
  ...native
}: FieldProps) {
  const base = useId();
  const child = oneCallerElement<ControlProps>(
    children,
    "Field's control (its child)",
  );

  const id = child.props.id ?? `${base}control`;
  const { describedBy, invalid, messages } = useFieldMessages(
    {
      description,
      error,
      warning,
      keepDescription,
      ...(errorLang ? { errorLang } : {}),
    },
    child.props["aria-describedby"],
  );
  const disabled = Boolean(child.props.disabled);

  const control = cloneElement(child, {
    id,
    "aria-describedby": describedBy,
    "aria-invalid": invalid ? true : child.props["aria-invalid"],
  });

  if (actions && actionsAfterControl)
    return (
      <div
        {...native}
        data-slot="field"
        data-invalid={invalid || undefined}
        data-disabled={disabled || undefined}
        // Label and action share the first row, the action on the
        // label's first line when the label wraps; the control spans the
        // second, the description and error lines follow (the empty
        // error line is out of the flow, as in the column below).
        className={cn(
          "grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-1.5",
          "*:data-[slot=field-description]:col-span-2 *:data-[slot=field-error]:col-span-2 *:data-[slot=field-warning]:col-span-2",
          className,
        )}
      >
        <div className="col-start-1 row-start-1 min-w-0">
          <FieldLabel
            label={label}
            optionalLabel={optionalLabel}
            htmlFor={id}
            labelHidden={labelHidden}
            disabled={disabled}
          />
        </div>
        <div
          data-slot="field-control"
          className="col-span-2 row-start-2 min-w-0"
        >
          {control}
        </div>
        <div
          data-slot="field-actions"
          className="col-start-2 row-start-1 flex min-w-0 items-start justify-end"
        >
          {actions}
        </div>
        {messages}
      </div>
    );

  return (
    <div
      {...native}
      data-slot="field"
      data-invalid={invalid || undefined}
      data-disabled={disabled || undefined}
      className={cn("flex min-w-0 flex-col gap-1.5", className)}
    >
      <FieldLabel
        label={label}
        optionalLabel={optionalLabel}
        htmlFor={id}
        labelHidden={labelHidden}
        actions={actions}
        disabled={disabled}
      />
      {control}
      {messages}
    </div>
  );
}
