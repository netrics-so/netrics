"use client";
import type { ReactNode } from "react";
import { Button } from "@netrics/ui/components/button";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import { BuilderRow } from "../../fields/condition-builder";
import { useListKeys, useRemoveFocus } from "../../fields/removable";

/**
 * The bookkeeping of a repeated part of a step (renames, matching
 * columns, inputs, aggregations), as the builders keep theirs
 * (fields/removable.ts): a stable key per entry, and after a removal the
 * focus on the Remove now in its place, else the one before, else Add.
 */
export function useRepeatRows(length: number) {
  const keys = useListKeys(length);
  const focus = useRemoveFocus();
  return {
    key: (index: number) => keys.keys[index]!,
    /** Removes entry `index`: `apply` must change the list in this event. */
    remove: (index: number, apply: () => void) => {
      keys.removed(index);
      focus.removing(index);
      apply();
    },
    /** Adds an entry: `apply` must change the list in this event. */
    add: (apply: () => void) => {
      keys.added();
      apply();
    },
    removeProps: focus.removeProps,
    addProps: focus.addProps,
  };
}

/**
 * One entry of a repeated part of a step: the builders' row box (one look
 * for every row of the form), named by `label`, its fields, and a Remove
 * for it while there is more than one.
 */
export function RepeatRow({
  label,
  onRemove,
  removeProps,
  t,
  children,
}: {
  label: string;
  onRemove?: () => void;
  /** From useRepeatRows: where the focus goes after a removal. */
  removeProps: Record<string, string>;
  t: WebTranslator<"data">;
  children: ReactNode;
}) {
  return (
    <BuilderRow label={label}>
      {children}
      {onRemove ? (
        <div>
          <Button
            {...removeProps}
            type="button"
            variant="ghost"
            size="small"
            icon="trash"
            aria-label={t("stepForm.removeItem", { name: label })}
            onClick={onRemove}
          >
            {t("remove")}
          </Button>
        </div>
      ) : null}
    </BuilderRow>
  );
}

/** Adds an entry to a repeated part ("Add input", "Add aggregation"). */
export function AddRowButton({
  onClick,
  disabled,
  disabledReason,
  addProps,
  children,
}: {
  onClick: () => void;
  disabled?: boolean;
  /** Why no entry can be added (with disabled). */
  disabledReason?: string;
  /** From useRepeatRows: the focus lands here when the last row goes. */
  addProps: Record<string, string>;
  children: ReactNode;
}) {
  return (
    <div>
      <Button
        {...addProps}
        type="button"
        variant="secondary"
        size="small"
        icon="plus"
        disabled={disabled}
        disabledReason={disabledReason}
        onClick={onClick}
      >
        {children}
      </Button>
    </div>
  );
}
