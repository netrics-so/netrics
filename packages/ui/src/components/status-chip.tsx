import type { ComponentProps } from "react";

import { cn } from "#lib/cn";

export type StatusTone = "ok" | "warning" | "error" | "neutral";

const TONES: Record<StatusTone, string> = {
  ok: "bg-ok-tint text-ok",
  warning: "bg-warn-tint text-warn",
  error: "bg-bad-tint text-bad",
  neutral: "bg-fill text-ink-muted",
};

export type StatusChipProps = ComponentProps<"span"> & { tone: StatusTone };

/**
 * The state of something (a source, a sync) in a word, with a dot in the
 * same colour. The word carries the meaning; colour only repeats it.
 */
export function StatusChip({
  tone,
  className,
  children,
  ...props
}: StatusChipProps) {
  return (
    <span
      data-slot="status-chip"
      data-tone={tone}
      className={cn(
        "inline-flex w-fit max-w-full min-w-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs leading-4 font-semibold whitespace-nowrap",
        "before:size-1.5 before:shrink-0 before:rounded-full before:bg-current",
        TONES[tone],
        className,
      )}
      {...props}
    >
      {/* One line; cut with an ellipsis in a narrow container, the full
          text stays in the DOM. */}
      <span className="min-w-0 truncate">{children}</span>
    </span>
  );
}
