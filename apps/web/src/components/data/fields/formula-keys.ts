import { isComposing } from "@netrics/ui/lib/composing";

import type { formulaCompletions } from "@netrics/domain";

/*
 * The formula field's key handling, moved unchanged from the legacy
 * FormulaInput (components/data/formula-input.tsx) when it was deleted
 * (web UI redesign, stage 5, Task 16).
 */

/**
 * Suggestions open by themselves only while a column or function name is
 * typed. Operators wait for Ctrl+Space, so Tab and Enter after an operand
 * keep their usual meaning.
 */
export function opensByItself(
  result: ReturnType<typeof formulaCompletions>,
  cursor: number,
): boolean {
  return result.items.length > 0 && result.from < cursor;
}

/** The parts of a keydown event the suggestion list reacts to. */
export interface FormulaKey {
  key: string;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  isComposing: boolean;
  keyCode: number;
}

/** What a key does to the suggestion list; null leaves it to the textarea. */
export function formulaKeyAction(
  event: FormulaKey,
  expanded: boolean,
): "open" | "next" | "previous" | "accept" | "close" | null {
  // An input method (IME) is composing: its keys are not ours.
  if (isComposing(event)) return null;
  if (event.ctrlKey && event.key === " ") return "open";
  if (!expanded) return null;
  if (event.key === "ArrowDown") return "next";
  if (event.key === "ArrowUp") return "previous";
  if (event.key === "Escape") return "close";
  const plain =
    !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey;
  return plain && (event.key === "Enter" || event.key === "Tab")
    ? "accept"
    : null;
}
