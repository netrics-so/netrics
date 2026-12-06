import type { ComponentProps } from "react";

import { cn } from "#lib/cn";

import { FIELD_BOX } from "./input";

/*
 * Registry item (shadcn base-nova "textarea"), rewritten: the Input's box
 * (border, focus, error, read-only, disabled) at least 44 px plus two
 * lines, resizable in height only. It grows with its content where the
 * browser supports field-sizing (Chromium); elsewhere `rows` and the
 * resize handle decide.
 */
export type TextareaProps = ComponentProps<"textarea">;

export function Textarea({ className, ...props }: TextareaProps) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        FIELD_BOX,
        "field-sizing-content min-h-24 resize-y px-3.5 py-2.5 leading-relaxed",
        className,
      )}
      {...props}
    />
  );
}
