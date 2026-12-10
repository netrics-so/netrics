/*
 * Lists the builders add to and remove from (conditions, groups, list
 * values): stable React keys for their items, and where the focus goes
 * when one is removed, so a keyboard user is never dropped on the body.
 */
import { useId, useLayoutEffect, useRef, useState } from "react";

/**
 * A key per item of a list of `length` items that stays with its item
 * when another is removed (the value shape sent to the API stays an
 * array). Call `removed(index)` and `added()` with the change; a list
 * that changes length from outside (a reset) gets keys appended or cut.
 */
export function useListKeys(length: number) {
  const next = useRef(0);
  const fresh = () => `item-${next.current++}`;
  const [keys, setKeys] = useState<string[]>(() =>
    Array.from({ length }, fresh),
  );
  let current = keys;
  if (keys.length !== length) {
    current =
      keys.length < length
        ? [...keys, ...Array.from({ length: length - keys.length }, fresh)]
        : keys.slice(0, length);
    setKeys(current);
  }
  return {
    keys: current,
    removed: (index: number) =>
      setKeys((all) => all.filter((_, at) => at !== index)),
    added: () => setKeys((all) => [...all, fresh()]),
  };
}

/**
 * Focus after a removal: the remove button now at the removed item's
 * place (the next item's), else the previous item's, else the list's add
 * button. Mark the remove buttons with `removeProps` and the add button
 * with `addProps`; call `removing(index)` with the removal. The parent
 * must apply the removal in the same render (a controlled list updated
 * in the same event): the focus moves after the next render of this
 * component, so a removal applied later would focus the wrong item.
 */
export function useRemoveFocus() {
  // useId's text holds colons: kept to what a selector takes unescaped.
  const scope = useId().replace(/[^\w-]/g, "");
  const pending = useRef<number | null>(null);
  useLayoutEffect(() => {
    const index = pending.current;
    if (index === null) return;
    pending.current = null;
    const buttons = [
      ...document.querySelectorAll<HTMLElement>(
        `[data-remove-scope="${scope}"]`,
      ),
    ];
    const target =
      buttons[index] ??
      buttons[index - 1] ??
      document.querySelector<HTMLElement>(`[data-add-scope="${scope}"]`);
    target?.focus();
  });
  return {
    removeProps: { "data-remove-scope": scope },
    addProps: { "data-add-scope": scope },
    removing: (index: number) => {
      pending.current = index;
    },
  };
}
