"use client";
import type { DataTableHandle } from "@netrics/ui/components/data-table";
import {
  createContext,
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
 * The Data page's own marker on its page frame: its tabs and New action
 * are looked up inside it (never across the whole document). The list's
 * rows are the table's: asked of its handle (ListTable).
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
 * The handle of the list's table (the shown section's ListFrame sets it):
 * its rows' keys and links, never its markup.
 */
export const ListTable =
  createContext<RefObject<DataTableHandle | null> | null>(null);

/**
 * The list's anchor (a hidden span in the page, to find the scroll
 * container), its table's handle (given to the list by ListTable), its
 * scroll, and in-page navigation (in-page-link.tsx) that remembers the row
 * an item opens from.
 */
export function useListReturn() {
  // Where the list is scrolled to, for Back from an editor.
  const anchor = useRef<HTMLSpanElement>(null);
  const table = useRef<DataTableHandle>(null);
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
          ...neighbours(table.current, rowId),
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
  return { anchor, table, scrolled, opener, nav };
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
  table,
}: {
  session: EditorSession | null;
  ended: EditorSession | null;
  clearEnded: () => void;
  anchor: RefObject<HTMLSpanElement | null>;
  table: RefObject<DataTableHandle | null>;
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
    focusRowOrNew(anchor.current, table.current, focusTo);
  }, [session, focusTo]);

  return { setFocusTo, setDeletedId, closedByTab };
}

/** A row and the rows after and before it, as the list shows them now. */
export function neighbours(
  table: DataTableHandle | null,
  rowId: string | null,
): Omit<Opener, "scroll"> {
  const ids = table?.rowKeys() ?? [];
  const at = rowId ? ids.indexOf(rowId) : -1;
  return {
    rowId,
    next: at >= 0 ? (ids[at + 1] ?? null) : null,
    previous: at > 0 ? (ids[at - 1] ?? null) : null,
  };
}

/** Focuses the first of `ids` the list shows, else the New action. */
function focusRowOrNew(
  anchor: Element | null,
  table: DataTableHandle | null,
  ids: (string | null)[],
) {
  for (const id of ids) {
    const link = id ? table?.rowControl(id) : null;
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
