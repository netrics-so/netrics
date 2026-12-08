import type { AriaAttributes } from "react";

/*
 * The native attributes every component passes on (README "Rules"):
 * `data-*` (test ids, state hooks), `aria-*` and `id`. Components whose
 * props are not a native element's own add this type and spread the rest
 * of their props on their interactive element (a trigger, a radiogroup,
 * a dialog's popup) or, without one, their root.
 *
 * TypeScript cannot make a dropped attribute an error in JSX: it accepts
 * any hyphenated attribute on any component. Each component family's
 * unit test checks that `data-testid` and an `aria-*` reach the element.
 */
export type NativeAttributes = AriaAttributes & {
  id?: string;
  [data: `data-${string}`]: string | number | boolean | undefined;
};
