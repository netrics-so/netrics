"use client";

import type { ReactElement } from "react";

import type { FieldFormat } from "@netrics/domain";

import { FormatField } from "@/components/data/fields/format-field";

import { useUnfinishedRegistry } from "../../context/studio-context";
import { useHeld, type HeldAt } from "../../session/use-held";

/**
 * A number format (`FormatField`) whose partial currency code is the
 * Studio's unfinished text (spec "Validation by state", my call 24): the
 * registry is its one source under `heldKey`, so Save refuses while it is
 * held, its issue leads to the box (`at.fieldId`, the box's id), and the
 * box shows it again after a reselection. Another kind has no code:
 * choosing one drops the held code. A measure's formats and a rows
 * widget's column formats.
 */
export function HeldFormatField({
  heldKey,
  at,
  value,
  onValueChange,
  label,
  noneLabel,
  groupLabel,
}: {
  heldKey: string;
  /** Where the held code is listed and leads (`fieldId`: the box's id). */
  at: HeldAt;
  value: FieldFormat | null;
  onValueChange(value: FieldFormat | null): void;
  /** The format list's label ("Format" unless given). */
  label?: string;
  /** What none means here ("As its measure or column", "Default"). */
  noneLabel: string;
  /** The fieldset's name among several formats. */
  groupLabel: string;
}): ReactElement {
  const registry = useUnfinishedRegistry();
  const code = useHeld({
    key: heldKey,
    value: value?.kind === "currency" ? (value.currency ?? "") : "",
    at,
    // The box's own reading: a whole code or none is a format.
    parse: (text, format: FieldFormat | null) =>
      format === null ? { ok: false, issue: null } : { ok: true, value: text },
  });
  return (
    <FormatField
      {...(label !== undefined ? { label } : {})}
      value={value}
      noneLabel={noneLabel}
      currencyId={at.fieldId}
      groupLabel={groupLabel}
      // In the Studio the registry is the one source of a held code: the
      // box shows it, or the format's code when none is held. Outside it
      // the box keeps its own text.
      {...(registry ? { text: code.held ? code.text : null } : {})}
      onChange={(format) => {
        // Another kind has no code: nothing is left unfinished.
        if (format?.kind !== "currency") registry?.clear(heldKey);
        onValueChange(format);
      }}
      onTextChange={(text, format) => {
        if (registry) code.onTextChange(text, format);
      }}
    />
  );
}
