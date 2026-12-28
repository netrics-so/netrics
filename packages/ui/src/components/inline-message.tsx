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

/**
 * The tone, and its icon before the text so the tone does not rely on
 * colour. A note (`muted`) shows its info icon on request (`icon`, off by
 * default). A warning or an error always keeps its icon: without it a
 * 12 px warning reads as body text, so `icon={false}` is a type error
 * there.
 */
type ToneAndIcon =
  { tone: "muted"; icon?: boolean } | { tone: "warn" | "bad"; icon?: true };

export type InlineMessageProps = NativeAttributes &
  ToneAndIcon & {
    /**
     * Announces the line. "status" (role="status", polite: "Uploading…", a
     * result): the line is on the page before its text changes. Render it
     * always and change its children; while it has no text it keeps its
     * role and shows nothing (out of the layout). A status line mounted
     * together with its text is not reliably announced (NVDA, JAWS).
     * "alert" (role="alert", at once: a failure the person did not ask
     * about) is the only one that may be mounted with its message. Absent:
     * no role, for a line that is there from the start or is read through a
     * control's aria-describedby.
     */
    live?: "status" | "alert";
    /**
     * A small text button after the text ("Try again"). It is part of an
     * announced line (its label is read after the message). It has no busy
     * state: while the retry runs, the caller takes the line away or ignores
     * a second press.
     */
    action?: { label: string; onAction: () => void };
    /**
     * The text's language when it is not the page's (a provider's English
     * words in a German page): `lang` on the text, not on the action.
     */
    lang?: string;
    /**
     * The text: one sentence or two, phrasing content only. Empty (null,
     * false, ""): the line keeps its root (and its role) and shows nothing.
     */
    children: ReactNode;
  };

/*
 * One look for a line under a field or in a panel: 12 px on a 16 px
 * line, the icon 14 px on the first line. "bad" is the field error's
 * look (Field, FieldGroup, Checkbox and FileDrop draw their errors with
 * it): weight 540, the bad colour, the error icon. "warn" is the same in
 * the warning ink with the warning icon (4.5:1 or more on every surface,
 * tokens.test.ts). "muted" is
 * the field description's look: normal weight, muted ink.
 *
 * A line a person must act on ("warn", "bad") is not hyphenated: it
 * breaks between words, and inside a word only when the word alone is
 * wider than the line. A note ("muted") is hyphenated as prose is.
 */
const BASE =
  "m-0 flex items-start gap-1.5 text-xs leading-4 break-words empty:absolute";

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
 *   720 px. It moves to the next line whole when it does not fit
 *   after the text, and wraps its own words only where the column is
 *   narrower than its label. It is part of the line's reading order, so a screen reader
 *   hears the message, then the button.
 * - Empty, it renders its root with its role and nothing inside, taken
 *   out of the layout (`empty:absolute`, as Field's error line): a
 *   status region that exists before its text arrives.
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
  // A warning or an error keeps its icon whatever is passed.
  const showIcon = look.iconByDefault || icon === true;
  const langAttribute = lang ? { lang } : {};
  const empty =
    children === null ||
    children === undefined ||
    typeof children === "boolean" ||
    children === "";
  return (
    <span
      {...native}
      {...(live ? { role: live } : {})}
      data-slot="inline-message"
      data-tone={tone}
      className={cn(BASE, look.className)}
    >
      {empty ? null : showIcon ? (
        <Icon name={look.icon} size={14} className="mt-px shrink-0" />
      ) : null}
      {empty ? null : action ? (
        <span className="min-w-0">
          <span {...langAttribute}>{children}</span>{" "}
          <button
            type="button"
            data-slot="inline-message-action"
            onClick={action.onAction}
            className={cn(
              // An inline block: whole after the text where it fits,
              // its own words wrapped (from its start) only in a column
              // narrower than its label (an 88 px rail), and a word broken
              // inside itself only when it alone is wider than the column
              // (anywhere: it counts for the block's min-content, so the
              // word never runs past the column where nothing hyphenates
              // it: a warning, an error, WebKit's German).
              "text-link cursor-pointer text-start [overflow-wrap:anywhere]",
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
