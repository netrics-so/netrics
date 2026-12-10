import type { ReactNode } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

import { Icon } from "./icon";

export type DisclosureProps = {
  /** The line that opens and closes it; names the summary control. */
  label: string;
  /** What it shows while open: steps, links, more detail. */
  children: ReactNode;
  /**
   * Open on the first render, and opened again whenever it turns true
   * (a refused key that sends the user back to the setup steps). The
   * user still opens and closes it freely.
   */
  open?: boolean;
  /** Layout only (margins, width), never the look. */
  className?: string;
} & NativeAttributes;

/**
 * Something to read on request, such as a provider's setup steps: a
 * native <details> whose <summary> is the control (keyboard, find in
 * page and assistive technology come with the element), at least 44 px
 * tall, with a chevron that turns when it opens. The content is quieter
 * 13 px text; links inside it are underlined in ink. The chevron follows
 * its own Disclosure only (a named group), also inside another open one. Native attributes
 * reach the summary, the interactive element.
 *
 * A server component: no client JavaScript of its own.
 */
export function Disclosure({
  label,
  children,
  open,
  className,
  ...native
}: DisclosureProps) {
  return (
    <details
      data-slot="disclosure"
      open={open}
      className={cn(
        "group/disclosure min-w-0 rounded-card bg-background",
        className,
      )}
    >
      <summary
        {...native}
        data-slot="disclosure-summary"
        className={cn(
          "flex min-h-11 cursor-pointer list-none items-center gap-2.5 rounded-card px-3.5 py-2.5 text-sm leading-5 font-[560] text-ink select-none",
          "outline-none focus-visible:focus-ring [&::-webkit-details-marker]:hidden",
        )}
      >
        <Icon
          name="chevron-right"
          size={16}
          className="shrink-0 text-ink-muted transition-transform duration-fast ease-standard group-open/disclosure:rotate-90"
        />
        <span className="min-w-0 flex-1 break-words hyphens-auto">{label}</span>
      </summary>
      <div
        data-slot="disclosure-content"
        className={cn(
          "flex min-w-0 flex-col gap-2 px-3.5 pb-3.5 ps-10 text-[13px] leading-5 break-words hyphens-auto text-ink-muted",
          "[&_a]:rounded-small [&_a]:font-[560] [&_a]:text-ink [&_a]:underline [&_a]:underline-offset-2 [&_a]:outline-none [&_a:focus-visible]:focus-ring",
          "[&_ol]:m-0 [&_ol]:flex [&_ol]:list-decimal [&_ol]:flex-col [&_ol]:gap-1.5 [&_ol]:ps-4 [&_p]:m-0",
        )}
      >
        {children}
      </div>
    </details>
  );
}
