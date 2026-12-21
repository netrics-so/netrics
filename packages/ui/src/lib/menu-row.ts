import type { KeyboardEvent } from "react";

/*
 * The row of a floating list (mockup ".menu button"): a dropdown menu's
 * item and a popover's item look the same. 36 px rows (44 px on phones,
 * touch target), 12 px icon gap, the small radius, the row's own colour
 * change with the fast duration. Only the selectors of the highlighted
 * state differ: a menu highlights the item it points at
 * (data-highlighted), a popover the hovered or focused one.
 */
export const MENU_ROW =
  "flex min-h-9 w-full cursor-pointer items-center gap-2.5 rounded-small px-2.5 py-1.5 text-left outline-none select-none max-phone:min-h-11 transition-colors duration-fast ease-standard";

/** What a popover row is marked with, for the arrow keys. */
export const POPOVER_ITEM = "popover-item";

const KEYS = new Set(["ArrowDown", "ArrowUp", "Home", "End"]);

/**
 * The arrow keys of a popover's rows, as in a menu: Down and Up move to
 * the next and previous row (wrapping around), Home and End to the first
 * and last. Only the rows on screen count: a disabled one, and one not
 * displayed at this width (a row a caller shows on phones only, like the
 * site frame's "Back to the app"), are passed over, as Tab passes them.
 * Keys pressed anywhere else (a field, a radio group, which use the
 * arrows themselves) are left alone.
 */
export function moveItemFocus(event: KeyboardEvent<HTMLElement>): void {
  if (!KEYS.has(event.key)) return;
  const target = event.target as HTMLElement;
  if (target.dataset.slot !== POPOVER_ITEM) return;
  const items = Array.from(
    event.currentTarget.querySelectorAll<HTMLElement>(
      `[data-slot="${POPOVER_ITEM}"]:not([disabled]):not([aria-disabled="true"])`,
    ),
  ).filter((item) => getComputedStyle(item).display !== "none");
  const index = items.indexOf(target);
  if (index < 0 || items.length === 0) return;
  const next =
    event.key === "Home"
      ? 0
      : event.key === "End"
        ? items.length - 1
        : (index + (event.key === "ArrowDown" ? 1 : -1) + items.length) %
          items.length;
  event.preventDefault();
  items[next]!.focus();
}
