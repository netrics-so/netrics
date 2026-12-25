import type { ComponentProps } from "react";

import { cn } from "#lib/cn";

import { SpinnerMark } from "./spinner";

export type StatusTone = "ok" | "warning" | "error" | "neutral";

const TONES: Record<StatusTone, string> = {
  ok: "bg-ok-tint text-ok",
  warning: "bg-warn-tint text-warn",
  error: "bg-bad-tint text-bad",
  neutral: "bg-fill text-ink-muted",
};

export type StatusChipProps = ComponentProps<"span"> & {
  tone: StatusTone;
  /**
   * Work under way ("Saving…", "Checking…"): a spinning ring in place of
   * the dot (still under reduced motion). The words say what is busy.
   */
  busy?: boolean;
};

/**
 * The state of something (a source, a sync) in a word, with a dot in the
 * same colour. The word carries the meaning; colour only repeats it.
 */
export function StatusChip({
  tone,
  busy = false,
  className,
  children,
  ...props
}: StatusChipProps) {
  return (
    <span
      data-slot="status-chip"
      data-tone={tone}
      data-busy={busy || undefined}
      className={cn(
        "inline-flex w-fit max-w-full min-w-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs leading-4 font-semibold [white-space:var(--truncate-wrap,nowrap)]",
        busy
          ? "before:hidden"
          : "before:size-1.5 before:shrink-0 before:rounded-full before:bg-current",
        TONES[tone],
        className,
      )}
      {...props}
    >
      {busy ? <SpinnerMark className="size-3 border-[1.5px]" /> : null}
      {/* One line; cut with an ellipsis in a narrow container, the full
          text stays in the DOM. Where a container sets
          --truncate-wrap: normal (a stacked DataTable row's status,
          #1160) it wraps at a word instead, balanced: its least width
          stays its longest word. */}
      <span className="min-w-0 overflow-hidden text-ellipsis [overflow-wrap:break-word] text-balance [white-space:var(--truncate-wrap,nowrap)]">
        {children}
      </span>
    </span>
  );
}
