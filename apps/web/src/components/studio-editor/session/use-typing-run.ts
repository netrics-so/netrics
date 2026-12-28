"use client";

import { useEffect, type Dispatch } from "react";

import type { StudioAction } from "@/lib/studio-document";

/**
 * Ends the typing run when a field loses the focus (#1466): typing in a
 * field joins one undo step only while the field keeps the focus, so
 * typing in it again later is a step of its own. One listener for every
 * field of the Studio (the bar, the inspector, review mode's sheet and
 * any layer); a blur with no typing run going on changes no state. It
 * never writes to the draft. It relies on React's own listeners (on the
 * root) running before this one on the document: a value a field commits
 * on its blur reaches the reducer, inside the run, before `endTyping`.
 */
export function useTypingRunEnd(dispatch: Dispatch<StudioAction>): void {
  useEffect(() => {
    const end = () => dispatch({ type: "endTyping" });
    document.addEventListener("focusout", end);
    return () => document.removeEventListener("focusout", end);
  }, [dispatch]);
}
