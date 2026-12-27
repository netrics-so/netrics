"use client";

import { useLayoutEffect, useRef, useState } from "react";

import { FIELD_LABEL } from "#components/field-message";
import { cn } from "#lib/cn";

/**
 * Actions' `besideFields` space: an empty line in a Field's label look
 * above the buttons, so they start where the Fields beside them put
 * their controls. Its height is the tallest label row of the Fields in
 * the same row (its parent's children), measured and followed as they
 * resize: a label that wraps to two lines lowers its control, and the
 * buttons with it. Before it is measured (the server's HTML), one line.
 * Hidden below 720 px, where such rows stack.
 */
export function LabelSpace() {
  const ref = useRef<HTMLSpanElement>(null);
  const [height, setHeight] = useState<number | null>(null);
  // Every render: a Field's label row can be another element after one
  // (actions added), so the observed rows are read again.
  useLayoutEffect(() => {
    const actions = ref.current?.parentElement;
    const row = actions?.parentElement;
    if (!actions || !row || typeof ResizeObserver === "undefined") return;
    const labels = [...row.children]
      .filter(
        (element) =>
          element !== actions && element.matches('[data-slot="field"]'),
      )
      .map((field) => field.firstElementChild)
      .filter((element): element is Element => element !== null);
    if (labels.length === 0) return;
    const measure = () => {
      const tallest = Math.max(
        ...labels.map((label) => label.getBoundingClientRect().height),
      );
      setHeight(tallest > 0 ? tallest : null);
    };
    const observer = new ResizeObserver(measure);
    for (const label of labels) observer.observe(label);
    measure();
    return () => observer.disconnect();
  });
  return (
    <span
      ref={ref}
      aria-hidden="true"
      data-slot="actions-label-space"
      className={cn(FIELD_LABEL, "invisible max-phone:hidden")}
      style={height === null ? undefined : { height }}
    >
      {" "}
    </span>
  );
}
