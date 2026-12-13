"use client";

import type { FocusEvent, KeyboardEvent, SyntheticEvent } from "react";

import { Actions } from "@netrics/ui/components/actions";
import { Button } from "@netrics/ui/components/button";
import { Field, FIELD_LABEL } from "@netrics/ui/components/field";
import { FieldGroup } from "@netrics/ui/components/field-group";
import { Input } from "@netrics/ui/components/input";
import { cn } from "@netrics/ui/lib/cn";

import type { KeyValue } from "@/lib/custom-api-builder";

import { issueProps, useFieldIssue } from "./field-issues";

/** Where the caret is in a value input ("Insert value" inserts there). */
export type Track = (
  event: SyntheticEvent<HTMLInputElement | HTMLTextAreaElement>,
) => void;

export interface KeyValueRowsProps {
  /** The group's name ("Query parameters"); also each input's context. */
  label: string;
  description?: string;
  rows: readonly KeyValue[];
  onChange: (rows: KeyValue[]) => void;
  nameLabel: string;
  valueLabel: string;
  addLabel: string;
  removeLabel: string;
  /** The ids of a row's inputs (their issues are found by them). */
  nameId: (index: number) => string;
  valueId: (index: number) => string;
  /** Follows the caret in a value input. */
  onTrackValue?: (index: number) => Track;
}

/**
 * Editable name and value rows (query parameters, headers, authorize
 * parameters; plan Task 22): a named group; each row a name and a value
 * Field, side by side from 720 px, and its Remove; "Add" under the rows.
 * Each input is named with its group and row ("Headers 2: Name"), so a
 * screen reader and a test tell the rows apart.
 */
export function KeyValueRows({
  label,
  description,
  rows,
  onChange,
  nameLabel,
  valueLabel,
  addLabel,
  removeLabel,
  nameId,
  valueId,
  onTrackValue,
}: KeyValueRowsProps) {
  const set = (index: number, patch: Partial<KeyValue>) =>
    onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  return (
    <FieldGroup label={label} {...(description ? { description } : {})}>
      <div className="flex min-w-0 flex-col gap-3">
        {rows.length ? (
          <ol className="m-0 flex min-w-0 list-none flex-col gap-3 p-0">
            {rows.map((row, index) => (
              <Row
                key={index}
                index={index}
                row={row}
                rowLabel={`${label} ${index + 1}`}
                nameLabel={nameLabel}
                valueLabel={valueLabel}
                removeLabel={removeLabel}
                nameId={nameId(index)}
                valueId={valueId(index)}
                onSet={(patch) => set(index, patch)}
                onRemove={() => onChange(rows.filter((_, i) => i !== index))}
                {...(onTrackValue ? { track: onTrackValue(index) } : {})}
              />
            ))}
          </ol>
        ) : null}
        <Actions>
          <Button
            variant="secondary"
            size="small"
            icon="plus"
            onClick={() => onChange([...rows, { key: "", value: "" }])}
          >
            {addLabel}
          </Button>
        </Actions>
      </div>
    </FieldGroup>
  );
}

function Row({
  row,
  rowLabel,
  nameLabel,
  valueLabel,
  removeLabel,
  nameId,
  valueId,
  onSet,
  onRemove,
  track,
}: {
  index: number;
  row: KeyValue;
  /** The row's name ("Headers 2"), before each input's own. */
  rowLabel: string;
  nameLabel: string;
  valueLabel: string;
  removeLabel: string;
  nameId: string;
  valueId: string;
  onSet: (patch: Partial<KeyValue>) => void;
  onRemove: () => void;
  track?: Track;
}) {
  const nameIssue = useFieldIssue(nameId);
  const valueIssue = useFieldIssue(valueId);
  const tracking = track
    ? {
        onFocus: track as (event: FocusEvent<HTMLInputElement>) => void,
        onSelect: track,
        onKeyUp: track as (event: KeyboardEvent<HTMLInputElement>) => void,
      }
    : {};
  return (
    // Stacked on phones, a row after the first starts at a hairline.
    // The cells align at their tops, so an error under one field never
    // moves the other input or Remove: the controls stay on one line.
    <li className="grid min-w-0 items-start gap-x-3 gap-y-2 not-first:border-t not-first:border-line-soft not-first:pt-3 phone:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto] phone:not-first:border-t-0 phone:not-first:pt-0">
      <Field label={nameLabel} {...issueProps(nameIssue)}>
        <Input
          id={nameId}
          aria-label={`${rowLabel}: ${nameLabel}`}
          value={row.key}
          spellCheck={false}
          autoComplete="off"
          onBlur={nameIssue.onBlur}
          onChange={(event) => onSet({ key: event.target.value })}
        />
      </Field>
      <Field label={valueLabel} {...issueProps(valueIssue)}>
        <Input
          id={valueId}
          aria-label={`${rowLabel}: ${valueLabel}`}
          value={row.value}
          spellCheck={false}
          autoComplete="off"
          {...tracking}
          onBlur={valueIssue.onBlur}
          onChange={(event) => onSet({ value: event.target.value })}
        />
      </Field>
      {/* In line with the inputs: from 720 px an empty line of a label's
          height (its look, the Field's gap) stands above Remove. */}
      <div className="flex min-w-0 flex-col gap-1.5">
        <span
          aria-hidden="true"
          data-slot="key-value-row-spacer"
          className={cn(FIELD_LABEL, "invisible max-phone:hidden")}
        >
          {nameLabel}
        </span>
        <Actions>
          <Button
            variant="ghost"
            icon="trash"
            aria-label={`${rowLabel}: ${removeLabel}`}
            onClick={onRemove}
          >
            {removeLabel}
          </Button>
        </Actions>
      </div>
    </li>
  );
}
