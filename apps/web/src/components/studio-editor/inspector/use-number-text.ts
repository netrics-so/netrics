"use client";

import { useState, useSyncExternalStore } from "react";

import type { NumberFieldTextChange } from "@netrics/ui/components/number-field";

import { useUnfinishedRegistry } from "../context/studio-context";
import type {
  UnfinishedText,
  UnfinishedTexts,
} from "../session/unfinished-texts";

const noItems: readonly UnfinishedText[] = [];
const subscribeNone = () => () => undefined;

/** Where a held text is listed and leads (the registry's entry, less its key and text). */
export type HeldAt = Omit<UnfinishedText, "key" | "text">;

/**
 * A NumberField's text kept by the page (spec "Validation by state", my
 * call 24; web UI redesign, stage 5, Task 13): what the field shows is
 * its unfinished text while one is held ("1,", a number past the limit, a
 * place another widget has), else the stored number. The unfinished text
 * lives in the Studio's registry under `key`, so Save refuses while it is
 * held, the leave guard asks, and it survives a remount (a tab switch, a
 * reselection, a breakpoint change). Outside the Studio (a test) it is
 * kept in the component.
 *
 * `hold(text)` keeps a text the page refused (the field's value would
 * overlap another widget); `release()` drops it. An empty text is a value
 * (null) only where `emptyIsValue` (a slide's duration: the default).
 */
export function useNumberText({
  key,
  value,
  at,
  emptyIsValue = false,
}: {
  key: string;
  value: number | null;
  at: HeldAt;
  emptyIsValue?: boolean;
}): {
  text: string;
  onTextChange: NumberFieldTextChange;
  hold(text: string): void;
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
  const text = held ?? (value === null ? "" : String(value));
  const hold = (next: string) => keep(registry, setOwn, key, at, next);
  const release = () => {
    if (registry) registry.clear(key);
    else setOwn(null);
  };
  return {
    text,
    onTextChange: (next, parsed) => {
      const unfinished =
        parsed === null && (next.trim() !== "" || !emptyIsValue);
      if (unfinished) hold(next);
      else release();
    },
    hold,
    release,
  };
}

function keep(
  registry: UnfinishedTexts | null,
  setOwn: (text: string) => void,
  key: string,
  at: HeldAt,
  text: string,
) {
  if (registry) registry.set({ ...at, key, text });
  else setOwn(text);
}
