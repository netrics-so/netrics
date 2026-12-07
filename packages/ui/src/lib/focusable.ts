/*
 * What can take the keyboard focus, for code that moves it (a flyout's
 * first field, the page header's hand-off between its two primary
 * actions). Elements hidden from assistive technology or taken out of
 * the tab order are left out: Base UI's hidden radio and checkbox inputs
 * (aria-hidden, tabindex -1) are not where focus should land.
 */
const CANDIDATES = [
  "a[href]",
  "button:not(:disabled)",
  'input:not([type="hidden"]):not(:disabled)',
  "select:not(:disabled)",
  "textarea:not(:disabled)",
  "[tabindex]",
];

export const FOCUSABLE = CANDIDATES.map(
  (selector) => `${selector}:not([tabindex="-1"]):not([aria-hidden="true"])`,
).join(", ");

/** The focusable elements inside `root`, in document order. */
export function focusables(root: ParentNode | null): HTMLElement[] {
  return root ? [...root.querySelectorAll<HTMLElement>(FOCUSABLE)] : [];
}

/**
 * The classes that make a layer footer's controls 44 px touch targets on
 * phones (Flyout and Modal use the same rule: every button and link in
 * the footer, however deep).
 */
export const FOOTER_TOUCH_TARGETS = "max-phone:[&_:is(button,a)]:min-h-11";
