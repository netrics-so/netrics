import {
  Children,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from "react";

/*
 * The one way this package reads an element a caller gave it (a `render`
 * link, an `asChild` child, a Field's control, a Tooltip's trigger).
 *
 * A Server Component may build that element. Next sends it to the client
 * component that receives it as React Flight output, and in development
 * Flight hands over an element whose model waits on another chunk (its
 * owner's debug info) as a lazy reference: `{ $$typeof: react.lazy,
 * _payload, _init }`, not an element. Its `props` and `type` are not
 * there, `isValidElement` says no, `Children.only` throws, and
 * `cloneElement` or Base UI's `render` cannot use it (#1227: the Stepper's
 * step links made `GET /gallery` answer 500 in `next dev`). Production
 * builds send the element inline, which is why only development failed.
 *
 * `Children.toArray` is React's public way to read children: it resolves
 * a lazy reference (a resolved one at once; a pending one suspends, as
 * rendering it would) and returns the element itself, keyed. So every
 * caller element goes through `callerElement` before its props or type
 * are read, it is cloned or passed on as a `render` element
 * (`server-boundary.test.ts` enforces this).
 */

/** The single element `node` is or resolves to; null for anything else. */
export function callerElement<P = Record<string, unknown>>(
  node: ReactNode,
): ReactElement<P> | null {
  const items = Children.toArray(node);
  const [first] = items;
  return items.length === 1 && isValidElement<P>(first) ? first : null;
}

/** As callerElement, for a prop that must be one element: says which. */
export function oneCallerElement<P = Record<string, unknown>>(
  node: ReactNode,
  what: string,
): ReactElement<P> {
  const element = callerElement<P>(node);
  if (!element) throw new Error(`${what} needs a single element.`);
  return element;
}
