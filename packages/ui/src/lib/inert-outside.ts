"use client";

import { useCallback, useEffect, useState, type RefObject } from "react";

/*
 * Everything behind an open modal layer (Flyout, Modal, Drawer, the
 * command palette) is `inert`: not focusable, not clickable, out of the
 * accessibility tree (#1399).
 *
 * Base UI 1.9 traps the focus with guards inside the popup, but a guard
 * moves the focus on in the next animation frame (FloatingFocusManager's
 * enqueueFocus), and it marks the page behind only `aria-hidden`. A second
 * Tab inside that frame (a busy machine, key repeat) left the layer for
 * the first control of the page behind (the shell's skip link), which a
 * keyboard user then activated without seeing it. With the page inert the
 * browser itself skips it, whatever the timing.
 *
 * What stays usable, walking from `<body>` as Base UI's own `aria-hidden`
 * does (utils/markOthers): the layer's own portal (its backdrop, focus
 * guards and popup, and the portals nested in it: a Select, menu or
 * Combobox opened from inside, a confirmation over it), and the
 * announcers (`[data-announcer]`: the notices' live regions, a busy
 * button's BusyLive, the Studio's), with the elements on the way to
 * them. Everything else at each level is made inert, other live regions
 * included: a live region of the page behind may hold controls, and what
 * it says belongs to that page. A portal opened later (a menu from
 * inside the layer) is untouched.
 *
 * Layers nest and close in any order: each element counts the layers
 * that made it inert and is released by the last; one that was inert
 * before any layer stays so.
 */

const PORTAL = "[data-base-ui-portal]";
/**
 * Marks an announcer: a live region that only speaks (no controls),
 * heard while a layer is open. Set it as `{ [ANNOUNCER]: "" }`.
 */
export const ANNOUNCER = "data-announcer";
const LIVE = `[${ANNOUNCER}]`;

const counts = new WeakMap<Element, number>();
/** Elements that were inert before a layer touched them. */
const ownInert = new WeakSet<Element>();

/** The elements on the way from `root` to each of `targets`, both included. */
function pathsTo(root: Element, targets: readonly Element[]): Set<Element> {
  const keep = new Set<Element>();
  for (const target of targets) {
    for (
      let node: Element | null = target;
      node && node !== root && !keep.has(node);
      node = node.parentElement
    )
      keep.add(node);
  }
  return keep;
}

/** The elements under `root` beside the kept paths, outermost first. */
function outside(
  root: Element,
  keep: ReadonlySet<Element>,
  stop: ReadonlySet<Element>,
): Element[] {
  const found: Element[] = [];
  const walk = (parent: Element) => {
    for (const child of Array.from(parent.children)) {
      if (stop.has(child)) continue;
      if (keep.has(child)) walk(child);
      else if (!["SCRIPT", "STYLE", "LINK", "TEMPLATE"].includes(child.tagName))
        found.push(child);
    }
  };
  walk(root);
  return found;
}

/**
 * Makes everything outside `layer`'s portal inert (see above) until the
 * returned function is called.
 */
export function inertOutside(layer: Element): () => void {
  const body = layer.ownerDocument.body;
  const own = layer.closest(PORTAL) ?? layer;
  const live = Array.from(body.querySelectorAll(LIVE)).filter(
    (region) => !own.contains(region),
  );
  const kept = [own, ...live];
  const marked = outside(body, pathsTo(body, kept), new Set(kept));
  for (const element of marked) {
    const count = counts.get(element) ?? 0;
    if (count === 0 && element.hasAttribute("inert")) ownInert.add(element);
    counts.set(element, count + 1);
    if (count === 0) element.setAttribute("inert", "");
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    for (const element of marked) {
      const count = (counts.get(element) ?? 1) - 1;
      counts.set(element, count);
      if (count > 0) continue;
      counts.delete(element);
      if (ownInert.has(element)) ownInert.delete(element);
      else element.removeAttribute("inert");
    }
  };
}

/**
 * While `open` and the layer's popup is in the document, everything
 * outside it is inert. Released as the layer starts to close (so the
 * focus can go back to the page), and on unmount.
 */
export function useInertOutside(popup: Element | null, open: boolean): void {
  useEffect(
    () => (open && popup ? inertOutside(popup) : undefined),
    [popup, open],
  );
}

/**
 * The popup's ref for a modal layer: keeps `ref` (useFinalFocus reads it)
 * and makes everything outside the popup's portal inert while `open`.
 * Stable across renders.
 */
export function useInertOutsideRef<T extends Element>(
  open: boolean,
  ref: RefObject<T | null>,
): (node: T | null) => void {
  const [node, setNode] = useState<T | null>(null);
  useInertOutside(node, open);
  return useCallback(
    (next: T | null) => {
      ref.current = next;
      setNode(next);
    },
    [ref],
  );
}
