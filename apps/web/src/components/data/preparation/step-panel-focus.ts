"use client";
import { useEffect, useId, useRef, useState } from "react";
import type { DataField, PreparationNode } from "@netrics/domain";
import type { SamplePage } from "../sample-pager";

/** The step whose form is open, with the columns of its input. */
export type StepEditing = { node: PreparationNode; fields: DataField[] };

/**
 * Focus around the open step form: its panel takes focus when it opens and
 * keeps it through a failed check; when it closes, focus goes back to the
 * control that opened it.
 */
export function useStepPanelFocus({
  removing,
  editing,
  adding,
  preview,
  selectedNode,
  busy,
}: {
  removing: boolean;
  editing: StepEditing | null;
  adding: boolean;
  preview: SamplePage | null;
  selectedNode: PreparationNode | undefined;
  busy: string | null;
}) {
  // The open step form's panel sits between the step list and the sample,
  // outside the sample's scrolling table, and takes focus when it opens
  // (#628).
  const stepFormTitle =
    removing && selectedNode
      ? ("removeStep" as const)
      : editing
        ? ("editStep" as const)
        : adding && preview
          ? ("addStep" as const)
          : null;
  const stepPanel = useRef<HTMLElement>(null),
    stepPanelTitleId = useId();
  useEffect(() => {
    if (stepFormTitle) stepPanel.current?.focus();
  }, [stepFormTitle]);
  // A form kept open after a failed check keeps focus in its panel: the
  // apply button it was on is disabled while the check runs.
  useEffect(() => {
    const panel = stepPanel.current;
    if (
      panel &&
      !busy &&
      (!document.activeElement || document.activeElement === document.body)
    )
      panel.focus();
  }, [busy, stepFormTitle]);
  // When the form closes (applied, cancelled, removed), focus goes back to
  // the control that opened it, or to the selected step when that control
  // is no longer available.
  const openForm = removing
    ? ("removeStep" as const)
    : editing
      ? ("editStep" as const)
      : adding
        ? ("addStep" as const)
        : null;
  const openers = useRef<
      Partial<Record<NonNullable<typeof openForm>, HTMLButtonElement | null>>
    >({}),
    stepsAside = useRef<HTMLDivElement>(null),
    lastForm = useRef(openForm);
  const [returnFocus, setReturnFocus] = useState<typeof openForm>(null);
  useEffect(() => {
    if (lastForm.current && !openForm) setReturnFocus(lastForm.current);
    lastForm.current = openForm;
  }, [openForm]);
  useEffect(() => {
    if (!returnFocus || busy) return;
    setReturnFocus(null);
    const opener = openers.current[returnFocus];
    (opener && !opener.disabled
      ? opener
      : stepsAside.current?.querySelector<HTMLButtonElement>(
          '[aria-current="step"]:not(:disabled)',
        )
    )?.focus();
  }, [returnFocus, busy]);
  return { stepFormTitle, stepPanel, stepPanelTitleId, openers, stepsAside };
}
