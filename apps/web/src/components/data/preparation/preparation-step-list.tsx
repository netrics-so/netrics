"use client";
import { useId, type ReactNode, type Ref } from "react";
import type { PreparationNode } from "@netrics/domain";
import { StatusChip } from "@netrics/ui/components/status-chip";
import { cn } from "@netrics/ui/lib/cn";
import { useT } from "@/lib/i18n/client";
import type { PreparationStepState } from "@/lib/preparation-editing";

/**
 * The preparation's steps, one row each: its number, its kind and what it
 * works on, its state (failed, or affected by a failed step) in words,
 * and at the end of the row whatever the editor puts there (the step's
 * Edit button and its menu). Under a failed or affected row a line says
 * why; under the selected row the editor may open the step's form.
 */
export function PreparationStepList({
  nodes,
  selected,
  states,
  failure,
  label,
  disabled,
  onSelect,
  title,
  actions,
  under,
  stepRef,
}: {
  nodes: PreparationNode[];
  selected: string;
  states: ReadonlyMap<string, PreparationStepState>;
  /** Translated message for the failed step, and the column it names (display name, or id when unknown). */
  failure: { message: string; column?: string } | null;
  label: (node: PreparationNode) => { title: string; detail?: string };
  disabled: boolean;
  onSelect: (nodeId: string) => void;
  /** The list's accessible name. */
  title?: string;
  /** The controls at the end of a step's row. */
  actions?: (node: PreparationNode, name: string) => ReactNode;
  /** What opens under a step's row (its form). */
  under?: (node: PreparationNode) => ReactNode;
  /** Each step's select button, by step id (focus after a move). */
  stepRef?: (nodeId: string) => Ref<HTMLButtonElement>;
}) {
  const t = useT("data"),
    listId = useId();
  return (
    <ol
      aria-label={title}
      className="m-0 flex list-none flex-col gap-2 p-0"
      data-slot="step-list"
    >
      {nodes.map((node, index) => {
        const state = states.get(node.id);
        const { title: name, detail } = label(node);
        const current = node.id === selected;
        const noteId =
          state === "affected" || (state === "failed" && failure)
            ? `${listId}-note-${index}`
            : undefined;
        return (
          <li
            key={node.id}
            data-state={state}
            className="flex min-w-0 flex-col gap-2"
          >
            <div
              className={cn(
                "flex min-w-0 items-center gap-1 rounded-card bg-surface pr-1.5 ring-inset",
                "transition-[box-shadow] duration-fast ease-standard",
                current
                  ? "shadow-raised ring-2 ring-accent"
                  : state === "failed"
                    ? "ring-1 ring-bad"
                    : "ring-1 ring-line",
              )}
            >
              <button
                ref={stepRef?.(node.id)}
                type="button"
                aria-current={current ? "step" : undefined}
                aria-describedby={noteId}
                disabled={disabled}
                onClick={() => onSelect(node.id)}
                className={cn(
                  "flex min-h-14 min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-card py-2 pl-3 text-left outline-none",
                  "focus-visible:focus-ring-inset disabled:cursor-default",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold tabular-nums",
                    current ? "bg-accent text-on-accent" : "bg-fill text-ink",
                  )}
                >
                  {index + 1}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-semibold text-ink">
                    {name}
                  </span>
                  {detail ? (
                    <span
                      className="truncate text-[13px] text-ink-muted"
                      title={detail}
                    >
                      {detail}
                    </span>
                  ) : null}
                </span>
                {state ? (
                  <StatusChip tone={state === "failed" ? "error" : "warning"}>
                    {t(`stepStatus.${state}`)}
                  </StatusChip>
                ) : null}
              </button>
              {actions?.(node, name)}
            </div>
            {state === "failed" && failure ? (
              <p id={noteId} className="m-0 px-3 text-[13px] text-bad">
                {t("stepFailed", { message: failure.message })}
                {failure.column
                  ? " " + t("stepFailedColumn", { column: failure.column })
                  : null}
              </p>
            ) : null}
            {state === "affected" ? (
              <p id={noteId} className="m-0 px-3 text-[13px] text-ink-muted">
                {t("stepAffected")}
              </p>
            ) : null}
            {under?.(node)}
          </li>
        );
      })}
    </ol>
  );
}
