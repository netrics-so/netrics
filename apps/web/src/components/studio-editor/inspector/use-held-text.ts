"use client";

import { useState, useSyncExternalStore } from "react";

import { useUnfinishedRegistry } from "../context/studio-context";
import type { UnfinishedText } from "../session/unfinished-texts";
import type { HeldAt } from "./use-number-text";

const noItems: readonly UnfinishedText[] = [];
const subscribeNone = () => () => undefined;

/**
 * A text field's text kept by the page while it is not a value the draft
 * takes (spec "Validation by state", my call 24; web UI redesign, stage
 * 5, Task 17): a text past its limit, a countdown's date or time that is
 * not a moment yet. What the field shows is the held text while there is
 * one, else `value`. As `useNumberText`: the text lives in the Studio's
 * registry under `key`, so Save refuses while it is held and its issue
 * leads to the field; `at.live` says while the field can show (the type
 * it belongs to), and a widget deleted takes it along. Outside the Studio
 * (a test) it is kept in the component.
 *
 * `hold(text, fieldId?)` keeps a text (`fieldId`: where its issue leads,
 * when not `at.fieldId`); `release()` drops it.
 */
export function useHeldText({
  key,
  value,
  at,
}: {
  key: string;
  value: string;
  at: HeldAt;
}): {
  text: string;
  held: boolean;
  hold(text: string, fieldId?: string): void;
  release(): void;
} {
  const registry = useUnfinishedRegistry();
  const [own, setOwn] = useState<string | null>(null);
  const items = useSyncExternalStore(
    registry?.subscribe ?? subscribeNone,
    () => registry?.items ?? noItems,
    () => noItems,
  );
  const held = registry
    ? (items.find((item) => item.key === key)?.text ?? null)
    : own;
  return {
    text: held ?? value,
    held: held !== null,
    hold(text, fieldId) {
      if (registry)
        registry.set({ ...at, ...(fieldId ? { fieldId } : {}), key, text });
      else setOwn(text);
    },
    release() {
      if (registry) registry.clear(key);
      else setOwn(null);
    },
  };
}
