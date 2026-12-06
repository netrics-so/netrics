import type { ComponentProps } from "react";

import { cn } from "#lib/cn";

/** A key or shortcut, such as ⌘K; inverts inside a tooltip. */
export function Kbd({ className, ...props }: ComponentProps<"kbd">) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center gap-1 rounded-small bg-fill px-1.5 font-sans text-xs leading-none font-medium text-ink-muted select-none",
        "in-data-[slot=tooltip-content]:bg-on-ink/15 in-data-[slot=tooltip-content]:text-on-ink",
        className,
      )}
      {...props}
    />
  );
}
