"use client";
import { useEffect, useRef, useState } from "react";
import {
  DURATION_UNITS,
  FIELD_FORMAT_MAX_DECIMALS,
  type DurationUnit,
  type FieldFormat,
} from "@netrics/domain";
import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";
import { Select } from "@netrics/ui/components/select";
import { useT } from "@/lib/i18n/client";
import {
  currencyDraft,
  currencyDraftInvalid,
  formatChoice,
  syncCurrencyDraft,
  typeCurrencyDraft,
} from "../format-editor";

// The legacy FormatEditor stays for the Studio and the Build pages
// (Finding 8); the Data area's editors use this one. The pure helpers
// live in the legacy file until it goes.
export {
  currencyDraft,
  currencyDraftInvalid,
  formatChoice,
  reportInvalidFormat,
  syncCurrencyDraft,
  typeCurrencyDraft,
  type CurrencyDraft,
} from "../format-editor";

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

/** A Select value for none and for automatic decimals (never ""). */
const NONE = "none";
const AUTO = "auto";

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
 * The text of a format's box and the format it makes, or null while it
 * makes none (a partial currency code): the ColorField contract.
 */
export type FormatTextChange = (
  text: string,
  value: FieldFormat | null,
) => void;

function CurrencyCode({
  value,
  onChange,
  disabled,
  text: pageText,
  onTextChange,
  id,
}: {
  id: string | undefined;
  value: Extract<FieldFormat, { kind: "currency" }>;
  onChange: (format: FieldFormat) => void;
  disabled: boolean;
  text: string | null | undefined;
  onTextChange: FormatTextChange | undefined;
}) {
  const t = useT("data"),
    input = useRef<HTMLInputElement>(null);
  // The page keeps the text (`text` given, null for none held): the box
  // shows exactly that, else the format's code, and keeps no copy of its
  // own that could differ; typing reaches the page, which answers in the
  // same event.
  const kept = pageText !== undefined;
  const [stored, setDraft] = useState(() => currencyDraft(value.currency));
  // Without onTextChange, as before: a code changed from outside resets
  // the box (derived state), and every text is passed on as a format.
  // With it, a partial code is passed on as text only: the format keeps
  // its last code, so the box resets only when the code itself changes
  // from outside (Undo, Reload), and the page hears that text too.
  const [seen, setSeen] = useState(value.currency);
  const [followed, setFollowed] = useState(0);
  let draft = stored;
  if (kept) {
    draft =
      pageText !== null
        ? typeCurrencyDraft(pageText)
        : currencyDraft(value.currency);
  } else if (!onTextChange) {
    draft = syncCurrencyDraft(stored, value.currency);
    if (draft !== stored) setDraft(draft);
  } else if (value.currency !== seen) {
    setSeen(value.currency);
    draft = syncCurrencyDraft(stored, value.currency);
    if (draft !== stored) {
      setDraft(draft);
      setFollowed((n) => n + 1);
    }
  }
  const report = useRef(onTextChange);
  report.current = onTextChange;
  const latest = useRef(value);
  latest.current = value;
  useEffect(() => {
    if (followed > 0) report.current?.(draft.text, latest.current);
    // Only when the code from outside replaced the text.
  }, [followed]);
  // A partial code is no code (review of #1019): the box is invalid until
  // it is a whole ISO code or empty, so Done and Save stop and say why.
  const message = currencyDraftInvalid(draft)
    ? t("fieldFormat.currencyInvalid")
    : "";
  // Without onTextChange the box marks itself invalid natively, so the
  // legacy reportInvalidFormat finds it; with it the page holds the text
  // and refuses itself (the Studio's unfinished-text registry).
  const native = onTextChange ? "" : message;
  useEffect(() => {
    input.current?.setCustomValidity(native);
  }, [native]);
  return (
    <Field
      label={t("fieldFormat.currency")}
      {...(message ? { error: message } : {})}
    >
      <Input
        ref={input}
        {...(id ? { id } : {})}
        value={draft.text}
        maxLength={3}
        {...(onTextChange ? {} : { pattern: "[A-Za-z]{3}" })}
        autoCapitalize="characters"
        autoComplete="off"
        spellCheck={false}
        disabled={disabled}
        placeholder={t("fieldFormat.currencyFromField")}
        onChange={(event) => {
          const next = typeCurrencyDraft(event.target.value);
          if (!kept) setDraft(next);
          const { currency: _currency, ...rest } = value;
          const format = next.given ? { ...rest, currency: next.given } : rest;
          if (!onTextChange) {
            onChange(format);
            return;
          }
          const whole = !currencyDraftInvalid(next);
          if (whole) {
            setSeen(next.given);
            onChange(format);
          }
          onTextChange(next.text, whole ? format : null);
        }}
      />
    </Field>
  );
}

/**
 * How a number is shown (#959, ADR 0032 §8), on @netrics/ui: none (as its
 * type and unit show it), a number, a count, a percent of a ratio or in
 * points, an amount of money (from the field's currency column or a fixed
 * code) or a duration. The props of the legacy FormatEditor; its root
 * keeps the hook `reportInvalidFormat` looks for.
 */
export function FormatField({
  label,
  value,
  onChange,
  noneLabel,
  disabled = false,
  description,
  text,
  onTextChange,
  currencyId,
  groupLabel,
}: {
  label?: string;
  value: FieldFormat | null | undefined;
  onChange: (format: FieldFormat | null) => void;
  /** What none means here ("From the field", "As the type shows it"). */
  noneLabel?: string;
  disabled?: boolean;
  /** One line under the format list, tied to it. */
  description?: string;
  /**
   * Every change of the currency box's text, with the format it makes or
   * null for a partial code, which then does not reach `onChange` (the
   * format keeps its last code). A code changed from outside is heard
   * too. Unset: as before, every text reaches `onChange`.
   */
  onTextChange?: FormatTextChange;
  /**
   * The currency box's text when the page keeps it (with `onTextChange`):
   * the held unfinished code, or null when none is held. The box then
   * shows exactly this, else the format's code, whenever it changes; it
   * keeps no copy of its own. Unset: the box keeps its own text.
   */
  text?: string | null;
  /** The currency box's id: an issue that names its text leads to it. */
  currencyId?: string;
  /**
   * The fieldset's name where several formats stand together (a format per
   * measure): its parts are then told apart ("Revenue", "Decimal places").
   */
  groupLabel?: string;
}) {
  const t = useT("data");
  const choice = formatChoice(value);
  const decimals =
    value && "decimals" in value && value.decimals !== undefined
      ? String(value.decimals)
      : AUTO;
  return (
    // `data-format-editor` is the hook of reportInvalidFormat (legacy
    // file), not a style: Done and Save stop on a partial currency code.
    <fieldset
      {...(groupLabel ? { "aria-label": groupLabel } : {})}
      data-slot="format-field"
      className="data-format-editor m-0 grid min-w-0 gap-4 border-0 p-0"
      disabled={disabled}
    >
      <Field label={label ?? t("fieldFormat.label")} description={description}>
        <Select
          value={choice === "" ? NONE : choice}
          disabled={disabled}
          options={CHOICES.map((option) => ({
            value: option === "" ? NONE : option,
            label:
              option === ""
                ? (noneLabel ?? t("fieldFormat.none"))
                : t(`fieldFormat.kinds.${option}`),
          }))}
          onValueChange={(next) =>
            onChange(formatOf(next === NONE ? "" : (next as Choice), value))
          }
        />
      </Field>
      {value &&
      (value.kind === "number" ||
        value.kind === "percent" ||
        value.kind === "currency") ? (
        <Field label={t("fieldFormat.decimals")}>
          <Select
            value={decimals}
            disabled={disabled}
            options={[
              { value: AUTO, label: t("fieldFormat.decimalsAuto") },
              ...Array.from(
                { length: FIELD_FORMAT_MAX_DECIMALS + 1 },
                (_, n) => ({ value: String(n), label: String(n) }),
              ),
            ]}
            onValueChange={(next) => {
              const { decimals: _decimals, ...rest } = value;
              onChange(
                next === AUTO ? rest : { ...rest, decimals: Number(next) },
              );
            }}
          />
        </Field>
      ) : null}
      {value?.kind === "currency" ? (
        <CurrencyCode
          value={value}
          onChange={onChange}
          disabled={disabled}
          text={text}
          onTextChange={onTextChange}
          id={currencyId}
        />
      ) : null}
      {value?.kind === "duration" ? (
        <Field label={t("fieldFormat.durationUnit")}>
          <Select
            value={value.unit}
            disabled={disabled}
            options={DURATION_UNITS.map((unit) => ({
              value: unit,
              label: t(`fieldFormat.units.${unit}`),
            }))}
            onValueChange={(next) =>
              onChange({ kind: "duration", unit: next as DurationUnit })
            }
          />
        </Field>
      ) : null}
    </fieldset>
  );
}
