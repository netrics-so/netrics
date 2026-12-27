"use client";

import { useSyncExternalStore } from "react";

import { Kbd } from "@netrics/ui/components/kbd";

import { isApple } from "@/components/shell/use-shortcut-label";
import { useT } from "@/lib/i18n/client";

const subscribe = () => () => {};

/** The Studio's shortcuts as this system writes them ("⌘Z", "Ctrl+Z"). */
function keysFor(apple: boolean) {
  const mod = (key: string) => (apple ? `⌘${key}` : `Ctrl+${key}`);
  return {
    save: mod("S"),
    undo: mod("Z"),
    redo: apple ? "⇧⌘Z" : "Ctrl+Y",
    redoAlso: apple ? null : "Ctrl+Shift+Z",
    copy: mod("C"),
    paste: mod("V"),
    duplicate: mod("D"),
    delete: apple ? "⌫" : "Delete",
    moveSlide: apple ? "⌥↑↓" : "Alt+↑↓",
    apple,
  };
}

const KEYS = { apple: keysFor(true), other: keysFor(false) };

/** This system's keys; null on the server and before hydration. */
export function useKeys() {
  return useSyncExternalStore(
    subscribe,
    () => (isApple() ? KEYS.apple : KEYS.other),
    () => null,
  );
}

export type Keys = NonNullable<ReturnType<typeof useKeys>>;

/** The keyboard shortcuts' list, as the popover shows it. */
export function ShortcutList({ keys }: { keys: Keys | null }) {
  const t = useT("studio.bar");
  const shift = keys?.apple ? "⇧" : "Shift+";
  const rows: Array<[string, string[]]> = keys
    ? [
        [t("keys.save"), [keys.save]],
        [t("keys.undo"), [keys.undo]],
        [
          t("keys.redo"),
          [keys.redo, ...(keys.redoAlso ? [keys.redoAlso] : [])],
        ],
        [t("keys.copy"), [keys.copy]],
        [t("keys.paste"), [keys.paste]],
        [t("keys.duplicate"), [keys.duplicate]],
        [t("keys.move"), ["←↑→↓"]],
        [t("keys.resize"), [`${shift}←↑→↓`]],
        [t("keys.delete"), [keys.delete]],
        [t("keys.deselect"), ["Esc"]],
        [t("keys.moveSlide"), [keys.moveSlide]],
      ]
    : [];
  return (
    <dl className="m-0 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 text-[13px] leading-5">
      {rows.map(([label, shortcuts]) => (
        <div key={label} className="contents">
          <dt className="min-w-0 text-ink">{label}</dt>
          <dd className="m-0 flex justify-end gap-1">
            {shortcuts.map((shortcut) => (
              <Kbd key={shortcut}>{shortcut}</Kbd>
            ))}
          </dd>
        </div>
      ))}
    </dl>
  );
}
