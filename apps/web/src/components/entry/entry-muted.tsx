import type { HTMLAttributes, ReactElement, ReactNode } from "react";

import { cn } from "@netrics/ui/lib/cn";

/*
 * The entry pages' one quiet line (spec "The entry frame"): 13 px on a
 * 20 px line in the muted ink, the size of the frame's footer. Under a
 * button ("Not confirmed yet", what comes after "Create workspace") and
 * the footer's "Signed in as {email}" row. The one place its look is
 * written: an entry page puts its quiet line in this part, never the
 * classes by hand (entry-muted.test.tsx reads the entry files for them).
 *
 * `as`: a paragraph (default), or a `div` for a row that holds a control
 * (the footer's Sign out). `className` places it (a margin, the row's
 * flex layout); it does not restyle the text.
 */
export function EntryMuted({
  as: Element = "p",
  className,
  children,
  ...props
}: {
  as?: "p" | "div";
  className?: string;
  children: ReactNode;
} & Omit<HTMLAttributes<HTMLElement>, "className" | "children">): ReactElement {
  return (
    <Element
      className={cn("m-0 text-[13px] leading-5 text-ink-muted", className)}
      {...props}
    >
      {children}
    </Element>
  );
}
