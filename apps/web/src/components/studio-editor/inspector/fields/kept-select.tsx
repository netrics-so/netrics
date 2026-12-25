"use client";

import { Select, type SelectProps } from "@netrics/ui/components/select";
import { useLayoutEffect, useRef, useState } from "react";

/*
 * A Select whose list changes with its value (web UI redesign, stage 5,
 * Task 15): a saved choice the source lost ("total (not in the table)",
 * a pinned version without the output, an aggregation the field no longer
 * allows) is listed only while it is chosen, and goes once another is.
 * Base UI's Select, when the chosen entry leaves the list in the same
 * change, puts back the value it was opened with (SelectPositioner's
 * `onMapChange`), so the choice would be undone. Here the Select starts
 * anew whenever its entries change, with the focus kept on it.
 */
export function KeptSelect(props: SelectProps & { id?: string }) {
  const entries = props.options.map((option) => option.value).join("\u0001");
  const [shown, setShown] = useState(entries);
  const refocus = useRef(false);
  if (shown !== entries) {
    setShown(entries);
    refocus.current = true;
  }
  useLayoutEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    const active = document.activeElement;
    // Only where the focus was on it: it went with the old Select.
    if (active && active !== document.body && active.isConnected) return;
    if (props.id) document.getElementById(props.id)?.focus();
  });
  return <Select key={entries} {...props} />;
}
