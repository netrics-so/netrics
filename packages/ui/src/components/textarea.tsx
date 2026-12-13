import type { ComponentProps } from "react";

import { cn } from "#lib/cn";

import { FIELD_BOX } from "./input";

/*
 * Registry item (shadcn base-nova "textarea"), rewritten: the Input's box
 * (border, focus, error, read-only, disabled) at least 44 px plus two
 * lines, resizable in height only. It grows with its content where the
 * browser supports field-sizing (Chromium); elsewhere `rows` and the
 * resize handle decide.
 *
 * `code`: an editor for JSON, a query or other code (plan Task 22):
 * monospace, never wrapped, no spelling marks. A long line scrolls
 * sideways inside the box and many lines scroll in it from 24 rem on, so
 * typed code never widens or lengthens the form beyond that. Its height
 * is fixed by `rows` (and the resize handle), not by the content.
 */
export type TextareaProps = ComponentProps<"textarea"> & {
  code?: boolean;
};

export function Textarea({ className, code = false, ...props }: TextareaProps) {
  return (
    <textarea
      data-slot="textarea"
      {...(code
        ? {
            wrap: "off",
            spellCheck: false,
            autoCapitalize: "off",
            autoCorrect: "off",
          }
        : {})}
      data-code={code || undefined}
      className={cn(
        FIELD_BOX,
        "min-h-24 resize-y px-3.5 py-2.5 leading-relaxed",
        code
          ? "field-sizing-fixed max-h-96 overflow-auto font-mono leading-5 whitespace-pre phone:text-[13px]"
          : "field-sizing-content",
        className,
      )}
      {...props}
    />
  );
}
