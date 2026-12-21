"use client";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import { pushPageState, replacePageState } from "@/lib/leave-guard";

import type { EditorSession, Opener } from "./editor/use-data-editor";
import { OPENED_HERE, type DataNav } from "./in-page-link";

/*
 * The way back from an item to the Data page's list: where the list was
 * scrolled to, the row the item was opened from with its neighbours, and
 * where the focus goes once the list shows again.
 */

/**
 * The Data page's own marker on its page frame: the list's row links and
 * tabs are looked up inside it (never by the package's internal
 * attributes, never across the whole document).
 */
export const DATA_PAGE = "data-data-page";

/** The Data page around `element`, else the document. */
export function dataPageOf(element: Element | null): ParentNode {
  return element?.closest(`[${DATA_PAGE}]`) ?? document;
}

/** The nearest ancestor that scrolls (the shell's <main>), or null. */
function scrollContainer(element: Element | null): Element | null {
  for (let node = element?.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if (overflowY === "auto" || overflowY === "scroll") return node;
  }
  return null;
}

/**
 * The list's anchor (a hidden span in the page, to find the scroll
 * container), its scroll, and in-page navigation (in-page-link.tsx) that
 * remembers the row an item opens from.
 */
export function useListReturn() {
  // Where the list is scrolled to, for Back from an editor.
  const anchor = useRef<HTMLSpanElement>(null);
  const scrolled = useRef(0);
  useEffect(() => {
    const container = scrollContainer(anchor.current);
    if (!container) return;
    const remember = () => (scrolled.current = container.scrollTop);
    container.addEventListener("scroll", remember, { passive: true });
    return () => container.removeEventListener("scroll", remember);
  }, []);

  // In-page navigation (in-page-link.tsx): the row an item opens from is
  // remembered with its neighbours and the list's scroll, for its return.
  const opener = useRef<Opener | null>(null);
  const nav = useMemo<DataNav>(
    () => ({
      open(href, rowId = null) {
        opener.current = {
          ...neighbours(anchor.current, rowId),
          scroll: scrolled.current,
        };
        // Through the leave guard's writes, as every shallow write of
        // the page (useUrlState().shallow): its marks stay.
        pushPageState(href, { [OPENED_HERE]: true });
      },
      show(href) {
        replacePageState(href);
      },
    }),
    [],
  );
  return { anchor, scrolled, opener, nav };
}

/**
 * Where the focus goes once the list shows again after a session ended:
 * the row it was opened from (deleted: the next row, else the previous),
 * else the page's New action. A tab that closed the item keeps the focus.
 */
export function useFocusReturn({
  session,
  ended,
  clearEnded,
  anchor,
}: {
  session: EditorSession | null;
  ended: EditorSession | null;
  clearEnded: () => void;
  anchor: RefObject<HTMLSpanElement | null>;
}) {
  // Where the focus goes once the list shows again: the row an item was
  // opened from (or, deleted, the next row, else the previous one), else
  // the page's New action; never the document's body.
  const [focusTo, setFocusTo] = useState<(string | null)[] | null>(null);
  const [deletedId, setDeletedId] = useState<string | null>(null);
  // A tab closed the item: the focus stays on that tab.
  const closedByTab = useRef(false);
  useLayoutEffect(() => {
    if (session || !ended) return;
    if (closedByTab.current) {
      closedByTab.current = false;
      setDeletedId(null);
      clearEnded();
      return;
    }
    const container = scrollContainer(anchor.current);
    if (container && ended.opener) container.scrollTop = ended.opener.scroll;
    const own = ended.opener?.rowId ?? ended.param.id;
    setFocusTo(
      own === deletedId
        ? [ended.opener?.next ?? null, ended.opener?.previous ?? null]
        : [own],
    );
    setDeletedId(null);
    clearEnded();
  }, [session, ended, clearEnded, deletedId]);
  useLayoutEffect(() => {
    if (session || !focusTo) return;
    setFocusTo(null);
    focusRowOrNew(anchor.current, focusTo);
  }, [session, focusTo]);

  return { setFocusTo, setDeletedId, closedByTab };
}

/** The page's row links in order, without the hidden copies. */
function rowLinks(anchor: Element | null): HTMLElement[] {
  const page = dataPageOf(anchor);
  return [
    ...page.querySelectorAll<HTMLElement>(
      'table a[data-row-id]:not([aria-hidden="true"])',
    ),
  ];
}

/** A row and the rows after and before it, as the list shows them now. */
export function neighbours(
  anchor: Element | null,
  rowId: string | null,
): Omit<Opener, "scroll"> {
  const ids = rowLinks(anchor).map((link) => link.dataset.rowId ?? "");
  const at = rowId ? ids.indexOf(rowId) : -1;
  return {
    rowId,
    next: at >= 0 ? (ids[at + 1] ?? null) : null,
    previous: at > 0 ? (ids[at - 1] ?? null) : null,
  };
}

/** Focuses the first of `ids` the list shows, else the New action. */
function focusRowOrNew(anchor: Element | null, ids: (string | null)[]) {
  const links = rowLinks(anchor);
  for (const id of ids) {
    const link = id ? links.find((row) => row.dataset.rowId === id) : null;
    if (link) {
      link.focus({ preventScroll: true });
      return;
    }
  }
  const page = dataPageOf(anchor);
  const fallback = [
    ...page.querySelectorAll<HTMLElement>("[data-new-action]"),
  ].find((button) => !button.closest("[inert]"));
  fallback?.focus({ preventScroll: true });
}
