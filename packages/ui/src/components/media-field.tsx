import { useId, type ReactElement, type ReactNode } from "react";

import type { NativeAttributes } from "#lib/native";

import { FieldLabel } from "./field";
import { useFieldMessages } from "./field-message";

export type MediaFieldProps = NativeAttributes & {
  /** The field's name; it names the group (an image setting: "Background"). */
  label: string;
  /** One line under the actions saying what the image is for. */
  description?: string;
  /**
   * What is wrong with the file or the choice ("The server refused the
   * file"); replaces the description, describes the group and marks it
   * invalid, in Field's error look.
   */
  error?: string;
  /**
   * The picture: an `<img alt="">` (it fills the square, contained) or,
   * without an image, an Icon on the square's fill.
   */
  preview: ReactNode;
  /**
   * What is chosen: its name first (a `Truncate`: one line, 14 px, ink),
   * then quieter lines (13 px, muted, tabular figures: its size; an
   * InlineMessage keeps its own tone). Nothing chosen: a muted
   * InlineMessage alone ("No logo chosen"), never a name-like "None": an
   * InlineMessage first never takes the name's look.
   */
  summary: ReactNode;
  /** Its buttons under the summary ("Change", "Remove"); they wrap. */
  actions: ReactNode;
};

/**
 * A file or picture chosen for a setting (the Studio's image settings):
 * Field's label, a summary row (a 48 px preview beside the chosen thing's
 * name and size), its actions under it, and Field's description or error
 * line. Not one control, so it is a group named by the label: entering
 * it, a screen reader says the field's name, and the actions need no
 * name of their own ("Change" in "Background"). The description or error
 * describes the group; an error marks it invalid (as FieldGroup does).
 * Native attributes reach the group.
 *
 * A server component: no client JavaScript of its own.
 */
export function MediaField({
  label,
  description,
  error,
  preview,
  summary,
  actions,
  "aria-describedby": ownDescribedBy,
  ...native
}: MediaFieldProps): ReactElement {
  const labelId = `${useId()}label`;
  const { describedBy, invalid, messages } = useFieldMessages(
    {
      ...(description ? { description } : {}),
      ...(error ? { error } : {}),
    },
    ownDescribedBy,
  );
  return (
    <div
      {...native}
      role="group"
      aria-labelledby={labelId}
      aria-describedby={describedBy}
      aria-invalid={invalid || undefined}
      data-slot="media-field"
      data-invalid={invalid || undefined}
      className="flex min-w-0 flex-col gap-1.5"
    >
      <FieldLabel id={labelId} label={label} />
      <div
        data-slot="media-field-summary"
        className="flex min-w-0 items-center gap-3"
      >
        <span
          data-slot="media-field-preview"
          className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-small bg-fill text-ink-muted [&>img]:size-full [&>img]:object-contain"
        >
          {preview}
        </span>
        <div
          data-slot="media-field-text"
          className="flex min-w-0 flex-1 flex-col text-[13px] leading-5 text-ink-muted tabular-nums [&>:first-child:not([data-slot=inline-message])]:text-sm [&>:first-child:not([data-slot=inline-message])]:font-[560] [&>:first-child:not([data-slot=inline-message])]:text-ink"
        >
          {summary}
        </div>
      </div>
      <div
        data-slot="media-field-actions"
        className="flex min-w-0 flex-wrap gap-2"
      >
        {actions}
      </div>
      {messages}
    </div>
  );
}
