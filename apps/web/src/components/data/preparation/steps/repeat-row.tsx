"use client";
import type { ReactNode } from "react";
import { Button } from "@netrics/ui/components/button";
import type { WebTranslator } from "@/lib/i18n/catalogs";

/**
 * One entry of a repeated part of a step (a rename, a pair of matching
 * columns, an aggregation): a group named by `label`, its fields, and a
 * Remove for it while there is more than one.
 */
export function RepeatRow({
  label,
  onRemove,
  t,
  children,
}: {
  label: string;
  onRemove?: () => void;
  t: WebTranslator<"data">;
  children: ReactNode;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex min-w-0 flex-col gap-3 rounded-card p-4 ring-1 ring-line-soft ring-inset"
    >
      {children}
      {onRemove ? (
        <div>
          <Button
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
    </div>
  );
}

/** Adds an entry to a repeated part ("Add input", "Add aggregation"). */
export function AddRowButton({
  onClick,
  disabled,
  disabledReason,
  children,
}: {
  onClick: () => void;
  disabled?: boolean;
  /** Why no entry can be added (with disabled). */
  disabledReason?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <Button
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
