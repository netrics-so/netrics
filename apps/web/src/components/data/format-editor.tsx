"use client";
import { useEffect, useId, useRef, useState } from "react";
import {
  DURATION_UNITS,
  FIELD_FORMAT_MAX_DECIMALS,
  type DurationUnit,
  type FieldFormat,
} from "@netrics/domain";
import { useT } from "@/lib/i18n/client";

/** The choices of the format list; percent is split by its base. */
const CHOICES = [
  "",
  "number",
  "count",
  "percentRatio",
  "percentPoints",
  "currency",
  "duration",
] as const;
type Choice = (typeof CHOICES)[number];

/** The format list's choice for a format ("percentRatio"), "" for none. */
export function formatChoice(format: FieldFormat | null | undefined): Choice {
  if (!format) return "";
  if (format.kind === "percent")
    return format.base === "ratio" ? "percentRatio" : "percentPoints";
  return format.kind;
}

/** A new format of `choice`, keeping the decimals the last one had. */
function formatOf(
  choice: Choice,
  previous: FieldFormat | null | undefined,
): FieldFormat | null {
  const decimals =
    previous && "decimals" in previous && previous.decimals !== undefined
      ? { decimals: previous.decimals }
      : {};
  switch (choice) {
    case "":
      return null;
    case "number":
      return { kind: "number", ...decimals };
    case "count":
      return { kind: "count" };
    case "percentRatio":
      return { kind: "percent", base: "ratio", ...decimals };
    case "percentPoints":
      return { kind: "percent", base: "points", ...decimals };
    case "currency":
      return { kind: "currency", ...decimals };
    case "duration":
      return {
        kind: "duration",
        unit: previous?.kind === "duration" ? previous.unit : "s",
      };
  }
}

/**
 * A currency format's fixed code: three letters, or empty to read the
 * field's currency column. Only a whole ISO code reaches the format.
 */
/**
 * What the currency box shows (review of #1019): the text typed, and the
 * code it last gave the format (none while it is no whole ISO code).
 */
export interface CurrencyDraft {
  text: string;
  given: string | undefined;
}

/** The draft for the format's code, as first shown. */
export function currencyDraft(code: string | undefined): CurrencyDraft {
  return { text: code ?? "", given: code };
}

/**
 * The draft after the format's code changed from outside (another field
 * edited, the code reset): the new code. A code the box itself gave, or
 * none while a partial code is typed, keeps the text as typed.
 */
export function syncCurrencyDraft(
  draft: CurrencyDraft,
  code: string | undefined,
): CurrencyDraft {
  return code === draft.given ? draft : currencyDraft(code);
}

/** Whether the box holds a partial code: text that is no whole ISO code. */
export function currencyDraftInvalid(draft: CurrencyDraft): boolean {
  return draft.text !== "" && draft.given === undefined;
}

/**
 * Reports the first format box in `root` that holds a partial code (its
 * message shown by the browser) and says whether there was one: Done and
 * Save stop on it.
 */
export function reportInvalidFormat(root: ParentNode | null): boolean {
  const invalid = root?.querySelector<HTMLInputElement>(
    ".data-format-editor input:invalid",
  );
  if (!invalid) return false;
  invalid.reportValidity();
  invalid.focus();
  return true;
}

/** The draft after typing `input`: three letters give a code, else none. */
export function typeCurrencyDraft(input: string): CurrencyDraft {
  const text = input.toUpperCase().slice(0, 3);
  return { text, given: /^[A-Z]{3}$/.test(text) ? text : undefined };
}

function CurrencyCode({
  value,
  onChange,
}: {
  value: Extract<FieldFormat, { kind: "currency" }>;
  onChange: (format: FieldFormat) => void;
}) {
  const t = useT("data"),
    errorId = useId(),
    input = useRef<HTMLInputElement>(null);
  const [stored, setDraft] = useState(() => currencyDraft(value.currency));
  // A code changed from outside resets the box (derived state).
  const draft = syncCurrencyDraft(stored, value.currency);
  if (draft !== stored) setDraft(draft);
  // A partial code is no code (review of #1019): the box is invalid until
  // it is a whole ISO code or empty, so Done and Save stop and say why.
  const message = currencyDraftInvalid(draft)
    ? t("fieldFormat.currencyInvalid")
    : "";
  useEffect(() => {
    input.current?.setCustomValidity(message);
  }, [message]);
  // The message stays outside the label: the box keeps its name.
  return (
    <div className="field">
      <label>
        {t("fieldFormat.currency")}
        <input
          ref={input}
          aria-invalid={message ? true : undefined}
          aria-describedby={message ? errorId : undefined}
          value={draft.text}
          maxLength={3}
          pattern="[A-Za-z]{3}"
          autoCapitalize="characters"
          placeholder={t("fieldFormat.currencyFromField")}
          onChange={(event) => {
            const next = typeCurrencyDraft(event.target.value);
            setDraft(next);
            const { currency: _currency, ...rest } = value;
            onChange(next.given ? { ...rest, currency: next.given } : rest);
          }}
        />
      </label>
      {message ? (
        <span className="error" id={errorId}>
          {message}
        </span>
      ) : null}
    </div>
  );
}

/**
 * How a number is shown (#959, ADR 0032 §8): none (as its type and unit
 * show it), a number, a count, a percent of a ratio or in points, an amount
 * of money (from the field's currency column or a fixed code) or a
 * duration. Used for fields, preparation steps, measures and widgets.
 */
export function FormatEditor({
  label,
  value,
  onChange,
  noneLabel,
  disabled = false,
  hint,
}: {
  label?: string;
  value: FieldFormat | null | undefined;
  onChange: (format: FieldFormat | null) => void;
  /** What none means here ("From the field", "As the type shows it"). */
  noneLabel?: string;
  disabled?: boolean;
  hint?: string;
}) {
  const t = useT("data"),
    id = useId(),
    hintId = useId();
  const choice = formatChoice(value);
  const decimals =
    value && "decimals" in value && value.decimals !== undefined
      ? String(value.decimals)
      : "";
  return (
    <fieldset className="data-format-editor" disabled={disabled}>
      <div className="field">
        <label htmlFor={id}>{label ?? t("fieldFormat.label")}</label>
        <select
          id={id}
          value={choice}
          aria-describedby={hint ? hintId : undefined}
          onChange={(event) =>
            onChange(formatOf(event.target.value as Choice, value))
          }
        >
          {CHOICES.map((option) => (
            <option key={option} value={option}>
              {option === ""
                ? (noneLabel ?? t("fieldFormat.none"))
                : t(`fieldFormat.kinds.${option}`)}
            </option>
          ))}
        </select>
        {hint ? (
          <p className="help" id={hintId}>
            {hint}
          </p>
        ) : null}
      </div>
      {value &&
      (value.kind === "number" ||
        value.kind === "percent" ||
        value.kind === "currency") ? (
        <label className="field">
          {t("fieldFormat.decimals")}
          <select
            value={decimals}
            onChange={(event) => {
              const { decimals: _decimals, ...rest } = value;
              onChange(
                event.target.value === ""
                  ? rest
                  : { ...rest, decimals: Number(event.target.value) },
              );
            }}
          >
            <option value="">{t("fieldFormat.decimalsAuto")}</option>
            {Array.from(
              { length: FIELD_FORMAT_MAX_DECIMALS + 1 },
              (_, n) => n,
            ).map((n) => (
              <option key={n} value={String(n)}>
                {n}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {value?.kind === "currency" ? (
        <CurrencyCode value={value} onChange={onChange} />
      ) : null}
      {value?.kind === "duration" ? (
        <label className="field">
          {t("fieldFormat.durationUnit")}
          <select
            value={value.unit}
            onChange={(event) =>
              onChange({
                kind: "duration",
                unit: event.target.value as DurationUnit,
              })
            }
          >
            {DURATION_UNITS.map((unit) => (
              <option key={unit} value={unit}>
                {t(`fieldFormat.units.${unit}`)}
              </option>
            ))}
          </select>
        </label>
      ) : null}
    </fieldset>
  );
}
