"use client";

import { RelativeTime } from "./relative-time";
import { TIME_SLOT } from "./time-slot";

/**
 * A catalog message with a time in it ("Orders: 3 records skipped in the
 * last sync · {time}"): `format` gets TIME_SLOT for the time, and the
 * time is a RelativeTime in its place, so the server and the first render
 * show the absolute time and the browser the relative words (no
 * hydration mismatch on the clock).
 */
export function TextWithTime({
  format,
  text,
  value,
  locale,
}: (
  | {
      /** The message, formatted with `TIME_SLOT` where the time goes. */
      format: (slot: string) => string;
      text?: never;
    }
  | {
      /** The same, already formatted (from a server component). */
      text: string;
      format?: never;
    }
) & {
  value: string | null;
  locale: string;
}) {
  const message = text ?? format(TIME_SLOT);
  const [before = "", after = ""] = message.split(TIME_SLOT);
  return (
    <>
      {before}
      <RelativeTime value={value} locale={locale} />
      {after}
    </>
  );
}
