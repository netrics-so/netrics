import type { ReactNode } from "react";

import { Icon } from "#components/icon";

/**
 * Why a choice cannot be made (Switch, a RadioGroup option, a CardOption
 * disabled with `disabledReason`), as Checkbox shows it: the row's last
 * line, after a lock glyph so it does not read as one more fact, in the
 * muted ink at 4.5:1 (never dimmed with the control). Its `id` describes
 * the control.
 */
export function ReasonLine({
  id,
  slot,
  children,
}: {
  id: string;
  slot: string;
  children: ReactNode;
}) {
  return (
    <span
      id={id}
      data-slot={slot}
      className="mt-0.5 flex items-start gap-1.5 text-[13px] leading-[18px] break-words hyphens-auto text-ink-muted"
    >
      <Icon name="lock" size={14} className="mt-0.5 shrink-0" />
      <span className="min-w-0">{children}</span>
    </span>
  );
}

/**
 * Props for a Base UI radio that is disabled with a reason: not natively
 * disabled (so it is not faded as a whole and its reason stays legible)
 * but `aria-disabled`, which Base UI's radiogroup treats as disabled for
 * the keyboard: the arrow keys and Tab skip it, as every disabled option
 * of a radiogroup. Its reason is its description and a line in the
 * reading order. Nothing chooses it:
 *
 * - a click: its default, which Base UI turns into a choice, is
 *   prevented; a click on a RadioGroup option's label reaches its hidden
 *   input, which RadioGroup refuses;
 * - a focus (a mouse press focuses it before its click): after an arrow
 *   key the group counts as touched, and Base UI's own focus handler
 *   then clicks the radio's hidden input, choosing it. It returns early
 *   when the React event is marked `defaultPrevented`, so this handler,
 *   which runs before it, marks the event. It does not cancel the focus
 *   (a focus event cannot be cancelled); it only stops the choice.
 */
export const HELD_RADIO = {
  "aria-disabled": true,
  onClick: (event: { preventDefault(): void }) => event.preventDefault(),
  onFocus: (event: { preventDefault(): void }) => event.preventDefault(),
} as const;
