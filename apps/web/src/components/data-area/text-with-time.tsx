"use client";

import { RelativeTime } from "./relative-time";

/** Stands for the time in a message until it is split. */
export const TIME_SLOT = "\u0000";

/**
 * A catalog message with a time in it ("Orders: 3 records skipped in the
 * last sync · {time}"): `format` gets TIME_SLOT for the time, and the
 * time is a RelativeTime in its place, so the server and the first render
 * show the absolute time and the browser the relative words (no
 * hydration mismatch on the clock).
 */
export function TextWithTime({
  format,
  value,
  locale,
}: {
  /** The message, formatted with `TIME_SLOT` where the time goes. */
  format: (slot: string) => string;
  value: string | null;
  locale: string;
}) {
  const [before = "", after = ""] = format(TIME_SLOT).split(TIME_SLOT);
  return (
    <>
      {before}
      <RelativeTime value={value} locale={locale} />
      {after}
    </>
  );
}
