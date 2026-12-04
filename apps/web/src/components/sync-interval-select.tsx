"use client";

import { SYNC_INTERVAL_PRESETS } from "@netrics/domain";

import type { Locale } from "@netrics/domain";

import { useLocale, useT } from "@/lib/i18n/client";
import { refreshInterval } from "@/lib/sources";

/**
 * What the sync interval select holds (#962): the default (no interval of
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

/** The select's value for a stored interval of the connection's own. */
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

/** The presets, and an interval of the connection's own that is none of them. */
function presetsWith(
  limits: SyncIntervalLimits,
  choice: SyncIntervalChoice,
): number[] {
  const presets = syncIntervalPresets(limits);
  if (choice.kind !== "preset" || presets.includes(choice.seconds))
    return presets;
  return [...presets, choice.seconds].sort((a, b) => a - b);
}

const valueOf = (choice: SyncIntervalChoice) =>
  choice.kind === "preset" ? String(choice.seconds) : choice.kind;

/**
 * The sync interval's select and custom minutes (#962): the default, the
 * presets within the connection's bounds, or custom minutes. Used on the
 * connection's page and in the custom API connect form.
 */
export function SyncIntervalSelect({
  id,
  limits,
  choice,
  onChange,
  disabled = false,
  defaultLabel,
}: {
  id: string;
  limits: SyncIntervalLimits;
  choice: SyncIntervalChoice;
  onChange: (choice: SyncIntervalChoice) => void;
  disabled?: boolean;
  /** The default option's text; "Default (interval)" otherwise. */
  defaultLabel?: (interval: string) => string;
}) {
  const t = useT("connections.syncInterval");
  const locale = useLocale();
  const label = (seconds: number) => durationLabel(seconds, locale);
  const defaultText = defaultLabel
    ? defaultLabel(label(limits.defaultSeconds))
    : t("defaultOption", { interval: label(limits.defaultSeconds) });
  return (
    <div className="sync-interval-select">
      <select
        id={id}
        value={valueOf(choice)}
        disabled={disabled}
        onChange={(event) => {
          const value = event.target.value;
          if (value === "default") onChange({ kind: "default" });
          else if (value === "custom")
            onChange({
              kind: "custom",
              minutes:
                choice.kind === "custom"
                  ? choice.minutes
                  : String(
                      Math.ceil(
                        (choice.kind === "preset"
                          ? choice.seconds
                          : limits.defaultSeconds) / 60,
                      ),
                    ),
            });
          else onChange({ kind: "preset", seconds: Number(value) });
        }}
      >
        <option value="default">{defaultText}</option>
        {presetsWith(limits, choice).map((seconds) => (
          <option key={seconds} value={String(seconds)}>
            {label(seconds)}
          </option>
        ))}
        <option value="custom">{t("customOption")}</option>
      </select>
      {choice.kind === "custom" ? (
        <div className="field">
          <label htmlFor={`${id}-minutes`}>{t("minutes")}</label>
          <input
            id={`${id}-minutes`}
            type="number"
            inputMode="numeric"
            min={Math.ceil(limits.minSeconds / 60)}
            max={Math.floor(limits.maxSeconds / 60)}
            step={1}
            value={choice.minutes}
            disabled={disabled}
            onChange={(event) =>
              onChange({ kind: "custom", minutes: event.target.value })
            }
          />
        </div>
      ) : null}
      <p className="help">
        {t("bounds", {
          min: label(limits.minSeconds),
          max: label(limits.maxSeconds),
        })}
      </p>
    </div>
  );
}
