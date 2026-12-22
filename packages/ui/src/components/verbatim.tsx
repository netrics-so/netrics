import { Fragment, type ReactNode } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

export type VerbatimProps = {
  /** The value, exactly as it must be read and copied. */
  children: string;
  /** Layout only, never the look. */
  className?: string;
} & NativeAttributes;

/** Characters a line may break after (nothing seems added there). */
const BREAK_AFTER = new Set(["@", ".", "/", "_"]);

/**
 * The value cut into parts: a `<wbr>` after `@`, `.`, `/` and `_`, and
 * each `-` held together with the character after it, so no line ends
 * on a hyphen that would read as one added.
 */
function parts(value: string): ReactNode[] {
  const out: ReactNode[] = [];
  let run = "";
  const flush = () => {
    if (run) out.push(run);
    run = "";
  };
  const chars = [...value];
  for (let i = 0; i < chars.length; i += 1) {
    const char = chars[i]!;
    const next = chars[i + 1];
    if (char === "-" && next !== undefined) {
      flush();
      out.push(
        <span key={i} className="whitespace-nowrap">
          {char + next}
        </span>,
      );
      i += 1;
      if (BREAK_AFTER.has(next)) out.push(<wbr key={`${i}b`} />);
      continue;
    }
    run += char;
    if (BREAK_AFTER.has(char)) {
      flush();
      out.push(<wbr key={`${i}b`} />);
    }
  }
  flush();
  return out;
}

/**
 * A value inside a sentence that must read exactly as it is: an email
 * address, a URL, a code. Prose around it may hyphenate (`hyphens:
 * auto`); this never does. Where the line is too short, it breaks after
 * `@`, `.`, `/` or `_` first, and never right after a `-` (a line ending
 * on one would look hyphenated); a part longer than the line breaks
 * anywhere, without a mark. The text, its copy and its accessible name
 * are the value unchanged (the parts are inline spans and `<wbr>`s).
 * `translate="no"`: a page translator leaves it alone.
 */
export function Verbatim({ children, className, ...native }: VerbatimProps) {
  return (
    <span
      {...native}
      data-slot="verbatim"
      translate="no"
      className={cn("hyphens-none [overflow-wrap:anywhere]", className)}
    >
      {parts(children).map((part, index) =>
        typeof part === "string" ? (
          <Fragment key={`t${index}`}>{part}</Fragment>
        ) : (
          part
        ),
      )}
    </span>
  );
}
