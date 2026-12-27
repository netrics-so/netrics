"use client";

import { useState, useSyncExternalStore } from "react";

import { useUnfinishedRegistry } from "../context/studio-context";
import type { UnfinishedText, UnfinishedTexts } from "./unfinished-texts";

/*
 * The Studio's one way to hold an unfinished text (spec "Validation by
 * state", my call 24): a field's text that is not a value the draft takes
 * yet ("1,", a partial currency code, an emptied Name, a filter formula
 * not applied) lives in the Studio's registry under its key, so Save
 * refuses while it is held (the banner lists it and leads to the field),
 * the leave guard asks, and the field shows it again after a remount (a
 * tab switch, a reselection, a breakpoint change, an Undo that brings a
 * dormant entry's field back). Outside the Studio (a test, the gallery)
 * the text is kept in the component.
 */

/** Where a held text is listed and leads (the registry's entry, less its key and text). */
export type HeldAt = Omit<UnfinishedText, "key" | "text">;

/**
 * What a field's text is: a value the draft takes, or a text to hold. A
 * held text's `issue` is its own words where "Finish or clear “label”."
 * does not fit (an emptied Name: "Enter a name."), null for those words;
 * `fieldId` is where its issue leads when not `at.fieldId` (a countdown's
 * time once its date is whole). `args` are what the field itself read
 * from the text with it (a NumberField's number, a ColorField's colour),
 * so the field's own reading decides.
 */
export type HeldParse<T, A extends unknown[] = []> = (
  text: string,
  ...args: A
) => HeldRead<T>;

/** What `parse` read: the value, or why the text is held. */
export type HeldRead<T> =
  | { ok: true; value: T }
  | { ok: false; issue: string | null; fieldId?: string };

const noItems: readonly UnfinishedText[] = [];
const noSubscription = () => () => undefined;

/** A registry's entries, followed (none without a registry). */
export function useRegistryItems(
  registry: UnfinishedTexts | null,
): readonly UnfinishedText[] {
  return useSyncExternalStore(
    registry?.subscribe ?? noSubscription,
    () => registry?.items ?? noItems,
    () => noItems,
  );
}

/** The Studio's held texts, followed (none outside the Studio). */
export function useUnfinishedItems(): readonly UnfinishedText[] {
  return useRegistryItems(useUnfinishedRegistry());
}

/**
 * The held text under `key`, dormant or not; null when none is held.
 * Selected in the snapshot: the registry keeps an unchanged entry's
 * object, so only the field whose entry changed renders again.
 */
export function useRegistryEntry(key: string): UnfinishedText | null {
  const registry = useUnfinishedRegistry();
  return useSyncExternalStore(
    registry?.subscribe ?? noSubscription,
    () => registry?.items.find((item) => item.key === key) ?? null,
    () => null,
  );
}

type Own = { text: string; issue: string | null };

/**
 * A field's text held while `parse` refuses it: `onTextChange` holds the
 * text (`parse` says no) or releases it (`parse` takes it), and returns
 * what `parse` read, so the caller applies the value on `ok` from the
 * same reading. `text` is the held text while there is
 * one, else `value` as text ("" for none); `issue` is the held text's own
 * words, or null.
 */
export function useHeld<T, A extends unknown[] = []>({
  key,
  value,
  at,
  parse,
}: {
  key: string;
  value: T;
  at: HeldAt;
  parse: HeldParse<T, A>;
}): {
  text: string;
  onTextChange(text: string, ...args: A): HeldRead<T>;
  held: boolean;
  issue: string | null;
} {
  const registry = useUnfinishedRegistry();
  const entry = useRegistryEntry(key);
  const [own, setOwn] = useState<Own | null>(null);
  const held: Own | null = registry
    ? entry && { text: entry.text, issue: entry.issue ?? null }
    : own;
  return {
    text:
      held?.text ??
      (value === null || value === undefined ? "" : String(value)),
    held: held !== null,
    issue: held?.issue ?? null,
    onTextChange(text, ...args) {
      const read = parse(text, ...args);
      if (read.ok) {
        if (registry) registry.clear(key);
        else setOwn(null);
      } else if (!registry)
        setOwn({ text, issue: read.issue ?? at.issue ?? null });
      else
        registry.set({
          ...at,
          ...(read.issue !== null ? { issue: read.issue } : {}),
          ...(read.fieldId ? { fieldId: read.fieldId } : {}),
          key,
          text,
        });
      return read;
    },
  };
}

/**
 * A NumberField's reading as a `HeldParse`: the number it names is taken;
 * no number is held, except an empty text where `emptyIsValue` (a slide's
 * duration: the default).
 */
export function heldNumber(
  emptyIsValue = false,
): HeldParse<number | null, [number | null]> {
  return (text, parsed) =>
    parsed !== null || (emptyIsValue && text.trim() === "")
      ? { ok: true, value: parsed }
      : { ok: false, issue: null };
}
