"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Keeps a keyboard or screen reader user's place across a save: fields
 * are disabled while a request runs, and a disabled field drops the
 * focus to the page. `remember()` at submit notes where the focus is;
 * `restore(id?)` once the request is over moves it to the element `id`
 * (the field a refusal is about) or back to the remembered element,
 * after the next render has enabled them again. A focus the person has
 * moved elsewhere in the meantime is left alone, unless a field was
 * refused.
 */
export function useKeepFocus(): {
  remember: () => void;
  restore: (id?: string | null) => void;
} {
  const saved = useRef<HTMLElement | null>(null);
  const [wanted, setWanted] = useState<{ id: string | null } | null>(null);
  useEffect(() => {
    if (!wanted) return;
    setWanted(null);
    const target = wanted.id
      ? document.getElementById(wanted.id)
      : saved.current;
    const active = document.activeElement;
    const lost = !active || active === document.body;
    if (!target || !target.isConnected) return;
    if (wanted.id || lost) target.focus();
  }, [wanted]);
  return {
    remember: () => {
      saved.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
    },
    restore: (id = null) => setWanted({ id }),
  };
}
