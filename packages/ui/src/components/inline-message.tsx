import type { ReactElement, ReactNode } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";
import { TAP_AREA } from "#lib/phone-target";

import { Icon, type IconName } from "./icon";

/**
 * What the line says about its subject: a quiet note (`muted`), something
 * to look at before going on (`warn`), or something wrong (`bad`).
 */
export type InlineMessageTone = "muted" | "warn" | "bad";

export type InlineMessageProps = NativeAttributes & {
  tone: InlineMessageTone;
  /**
   * The tone's icon before the text (info, warning, error), so the tone
   * does not rely on colour. Default: on for "warn" and "bad", off for
   * "muted".
   */
  icon?: boolean;
  /**
   * Announces the line: "status" (role="status", polite: "Uploading…",
   * a result) or "alert" (role="alert", at once: a failure the person
   * did not ask about). Absent: no role, for a line that is there from
   * the start or is read through a control's aria-describedby.
   */
  live?: "status" | "alert";
  /** A small text button after the text ("Try again"). */
  action?: { label: string; onAction: () => void };
  /**
   * The text's language when it is not the page's (a provider's English
   * words in a German page): `lang` on the text, not on the action.
   */
  lang?: string;
  /** The text: one sentence or two, phrasing content only. */
  children: ReactNode;
};

/*
 * One look for a line under a field or in a panel: 12 px on a 16 px
 * line, the icon 14 px on the first line. "bad" is the field error's
 * look (Field, FieldGroup, Checkbox and FileDrop draw their errors with
 * it): weight 540, the bad colour, the error icon. "warn" is the same in
 * the warning ink (4.5:1 on every surface, tokens.test.ts). "muted" is
 * the field description's look: normal weight, muted ink.
 *
 * A line a person must act on ("warn", "bad") is not hyphenated: it
 * breaks between words, and inside a word only when the word alone is
 * wider than the line. A note ("muted") is hyphenated as prose is.
 */
const BASE = "m-0 flex items-start gap-1.5 text-xs leading-4 break-words";

const TONES: Record<
  InlineMessageTone,
  { className: string; icon: IconName; iconByDefault: boolean }
> = {
  muted: {
    className: "text-ink-muted hyphens-auto",
    icon: "info",
    iconByDefault: false,
  },
  warn: {
    className: "font-[540] text-warn-ink",
    icon: "warning",
    iconByDefault: true,
  },
  bad: { className: "font-[540] text-bad", icon: "error", iconByDefault: true },
};

/**
 * A one-line message under a field or in a panel: a note, a warning or an
 * error, with an optional action ("Try again"). Field's error and warning
 * lines are drawn with it, so a message beside a field and the field's
 * own look the same.
 *
 * - The root is a `<span>` laid out as a block (flex), so it may stand
 *   in a paragraph, a label or a list item as well as on its own.
 * - The action is a native button (`type="button"`) in the text link's
 *   look, after the text and in its flow, with a 44 px tap area below
 *   720 px. It is part of the line's reading order, so a screen reader
 *   hears the message, then the button.
 * - Native attributes reach the root.
 *
 * A server component: no hooks (the action's handler needs a client
 * caller).
 */
export function InlineMessage({
  tone,
  icon,
  live,
  action,
  lang,
  children,
  ...native
}: InlineMessageProps): ReactElement {
  const look = TONES[tone];
  const showIcon = icon ?? look.iconByDefault;
  const langAttribute = lang ? { lang } : {};
  return (
    <span
      {...native}
      {...(live ? { role: live } : {})}
      data-slot="inline-message"
      data-tone={tone}
      className={cn(BASE, look.className)}
    >
      {showIcon ? (
        <Icon name={look.icon} size={14} className="mt-px shrink-0" />
      ) : null}
      {action ? (
        <span className="min-w-0">
          <span {...langAttribute}>{children}</span>{" "}
          <button
            type="button"
            data-slot="inline-message-action"
            onClick={action.onAction}
            className={cn(
              "text-link cursor-pointer whitespace-nowrap",
              TAP_AREA,
            )}
          >
            {action.label}
          </button>
        </span>
      ) : (
        <span className="min-w-0" {...langAttribute}>
          {children}
        </span>
      )}
    </span>
  );
}
