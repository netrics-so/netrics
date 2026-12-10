import type { ReactNode } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

export type ActionsProps = {
  /** Buttons (and button-styled links), in reading order. */
  children: ReactNode;
  /** "end" puts them at the end of the row (a form's Save, Cancel). */
  align?: "start" | "end";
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
  className,
  ...native
}: ActionsProps) {
  return (
    <div
      {...native}
      data-slot="actions"
      className={cn(
        "flex min-w-0 flex-wrap items-center gap-2",
        "max-phone:[&_[data-slot=button]]:min-h-11",
        align === "end" && "justify-end",
        className,
      )}
    >
      {children}
    </div>
  );
}
