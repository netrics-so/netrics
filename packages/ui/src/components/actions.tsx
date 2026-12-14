import type { ReactNode } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

import { FIELD_LABEL } from "./field-message";

export type ActionsProps = {
  /** Buttons (and button-styled links), in reading order. */
  children: ReactNode;
  /** "end" puts them at the end of the row (a form's Save, Cancel). */
  align?: "start" | "end";
  /**
   * Beside Fields in one row (a list entry's Remove after its inputs):
   * from 720 px the buttons start a Field's label line lower, so they
   * line up with the Fields' controls, whatever an error under one of
   * them does. Below 720 px, where such rows stack, nothing is added.
   */
  besideFields?: boolean;
  /** Layout only (margins, width), never the look. */
  className?: string;
} & NativeAttributes;

/**
 * A row of buttons under a form or a part of one. It wraps instead of
 * cutting long labels, and below 720 px its buttons are at least 44 px
 * high, a finger's target (as in WizardFrame's footer and PageState).
 * Native attributes reach its root.
 */
export function Actions({
  children,
  align = "start",
  besideFields = false,
  className,
  ...native
}: ActionsProps) {
  const row = cn(
    "flex min-w-0 flex-wrap items-center gap-2",
    "max-phone:[&_[data-slot=button]]:min-h-11",
    align === "end" && "justify-end",
  );
  if (!besideFields)
    return (
      <div {...native} data-slot="actions" className={cn(row, className)}>
        {children}
      </div>
    );
  return (
    <div
      {...native}
      data-slot="actions"
      className={cn("flex min-w-0 flex-col gap-1.5", className)}
    >
      {/* An empty line of a Field's label (its look, Field's gap). */}
      <span
        aria-hidden="true"
        data-slot="actions-label-space"
        className={cn(FIELD_LABEL, "invisible max-phone:hidden")}
      >
        {"\u00a0"}
      </span>
      <div className={row}>{children}</div>
    </div>
  );
}
