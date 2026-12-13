import { SYNC_INTERVAL_PRESETS, type Locale } from "@netrics/domain";

import { refreshInterval } from "@/lib/sources";

/**
 * A connection's sync interval as a form holds it (#962): the default (no interval of
 * the connection's own), a preset in seconds, or custom minutes as typed.
 */
export type SyncIntervalChoice =
  | { kind: "default" }
  | { kind: "preset"; seconds: number }
  | { kind: "custom"; minutes: string };

export interface SyncIntervalLimits {
  minSeconds: number;
  maxSeconds: number;
  defaultSeconds: number;
}

/** The presets within the bounds, the default left out (it has its own option). */
export function syncIntervalPresets(limits: SyncIntervalLimits): number[] {
  return SYNC_INTERVAL_PRESETS.filter(
    (seconds) =>
      seconds >= limits.minSeconds &&
      seconds <= limits.maxSeconds &&
      seconds !== limits.defaultSeconds,
  );
}

/** The form's choice for a stored interval of the connection's own. */
export function syncIntervalChoiceOf(
  chosenSeconds: number | null,
  limits: SyncIntervalLimits,
): SyncIntervalChoice {
  if (chosenSeconds === null) return { kind: "default" };
  // A preset, or one of whole seconds (set through the API, e.g. 90 s):
  // kept as it is, so saving it unchanged works.
  if (
    syncIntervalPresets(limits).includes(chosenSeconds) ||
    chosenSeconds % 60 !== 0
  )
    return { kind: "preset", seconds: chosenSeconds };
  return { kind: "custom", minutes: String(chosenSeconds / 60) };
}

/**
 * The seconds to send (null: the default), or why the choice is refused.
 */
export function resolveSyncInterval(
  choice: SyncIntervalChoice,
  limits: SyncIntervalLimits,
):
  | { ok: true; seconds: number | null }
  | { ok: false; problem: "wholeMinutes" | "tooShort" | "tooLong" } {
  if (choice.kind === "default") return { ok: true, seconds: null };
  if (choice.kind === "preset") return { ok: true, seconds: choice.seconds };
  const minutes = Number(choice.minutes.trim());
  if (
    !Number.isInteger(minutes) ||
    minutes <= 0 ||
    choice.minutes.trim() === ""
  )
    return { ok: false, problem: "wholeMinutes" };
  const seconds = minutes * 60;
  if (seconds < limits.minSeconds) return { ok: false, problem: "tooShort" };
  if (seconds > limits.maxSeconds) return { ok: false, problem: "tooLong" };
  return { ok: true, seconds };
}

const UNIT = {
  seconds: "second",
  minutes: "minute",
  hours: "hour",
  days: "day",
} as const;

/** An interval as a duration in its largest whole unit: "1 hour", "45 Minuten". */
export function durationLabel(seconds: number, locale: Locale): string {
  const { unit, count } =
    seconds % 60 === 0
      ? refreshInterval(seconds)
      : { unit: "seconds" as const, count: seconds };
  return new Intl.NumberFormat(locale, {
    style: "unit",
    unit: UNIT[unit],
    unitDisplay: "long",
  }).format(count);
}
