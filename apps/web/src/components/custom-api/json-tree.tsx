"use client";

import { useRef, useState, type KeyboardEvent } from "react";

import { formatDataPath, type DataPathSegment } from "@netrics/contracts";
import { Actions } from "@netrics/ui/components/actions";
import { Button } from "@netrics/ui/components/button";
import { Icon } from "@netrics/ui/components/icon";
import { cn } from "@netrics/ui/lib/cn";

import { useT } from "@/lib/i18n/client";

// The redacted, bounded test response as a collapsible tree (#807): click
// the list that holds the records, tick the fields to keep, or pick a
// value (the paging cursor). Paths are filled by clicking, never typed.

type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

export type JsonTreeMode = "records" | "fields" | "value";

/** One visible row of the tree. */
export interface TreeItem {
  /** The node's path from the tree's root ("" = the root). */
  path: string;
  depth: number;
  /** Key or index shown before the value; null for the root. */
  label: string | null;
  kind: "object" | "array" | "leaf" | "marker";
  value: Json;
  /** Children count (objects: keys, arrays: items the server sent). */
  size: number;
  expanded: boolean;
  /** An array whose items are objects: it can be the records. */
  recordList: boolean;
  /** Collapsed array rows showing only the first item: the rest's count. */
  hiddenItems: number;
}

/** "… 12 more" (arrays), the key "…" (objects): markers the server cut. */
const ARRAY_MARKER = /^… \d+ more$/;
const isMarkerText = (value: Json) =>
  typeof value === "string" &&
  (ARRAY_MARKER.test(value) ||
    value === "… (nested deeper)" ||
    value === "… (response too large to show)");

const isObject = (value: Json): value is { [key: string]: Json } =>
  value !== null && typeof value === "object" && !Array.isArray(value);

function isRecordList(value: Json): boolean {
  return (
    Array.isArray(value) &&
    value.some((item) => isObject(item)) &&
    value.every((item) => isObject(item) || isMarkerText(item))
  );
}

/** Levels below 2 start collapsed. */
export function initiallyExpanded(value: Json): Set<string> {
  const open = new Set<string>();
  const walk = (node: Json, segments: DataPathSegment[], depth: number) => {
    if (depth >= 2 || node === null || typeof node !== "object") return;
    open.add(formatDataPath(segments));
    if (Array.isArray(node)) {
      if (node.length) walk(node[0]!, [...segments, { index: 0 }], depth + 1);
    } else
      for (const [key, child] of Object.entries(node))
        if (key !== "…") walk(child, [...segments, { key }], depth + 1);
  };
  walk(value, [], 0);
  return open;
}

/** The rows the tree shows, in order, given which nodes are open. */
export function treeItems(
  value: Json,
  expanded: ReadonlySet<string>,
  showAll: ReadonlySet<string> = new Set(),
): TreeItem[] {
  const out: TreeItem[] = [];
  const visit = (
    node: Json,
    segments: DataPathSegment[],
    label: string | null,
    depth: number,
  ) => {
    const path = formatDataPath(segments);
    if (isMarkerText(node) || (label === "…" && typeof node === "string")) {
      out.push({
        path,
        depth,
        label: null,
        kind: "marker",
        value: label === "…" ? `… ${String(node)}` : node,
        size: 0,
        expanded: false,
        recordList: false,
        hiddenItems: 0,
      });
      return;
    }
    if (node === null || typeof node !== "object") {
      out.push({
        path,
        depth,
        label,
        kind: "leaf",
        value: node,
        size: 0,
        expanded: false,
        recordList: false,
        hiddenItems: 0,
      });
      return;
    }
    const open = expanded.has(path);
    const array = Array.isArray(node);
    const children: [string | number, Json][] = array
      ? node.map((child, index) => [index, child])
      : Object.entries(node).filter(([key]) => key !== "…");
    const marker = !array && Object.hasOwn(node, "…") ? node["…"] : undefined;
    const real = array ? children.filter(([, c]) => !isMarkerText(c)) : [];
    const shown =
      array && !showAll.has(path) && real.length > 1
        ? [children[0]!]
        : children;
    out.push({
      path,
      depth,
      label,
      kind: array ? "array" : "object",
      value: node,
      size: array ? real.length : children.length,
      expanded: open,
      recordList: isRecordList(node),
      hiddenItems: open ? children.length - shown.length : 0,
    });
    if (!open) return;
    for (const [key, child] of shown)
      visit(
        child,
        [...segments, typeof key === "number" ? { index: key } : { key }],
        typeof key === "number" ? `[${key}]` : key,
        depth + 1,
      );
    if (marker !== undefined)
      visit(marker, [...segments, { key: "…" }], "…", depth + 1);
  };
  visit(value, [], null, 0);
  return out;
}

export type TreeKeyAction =
  "next" | "prev" | "expand" | "collapse" | "toggle" | "more" | "pick" | null;

/**
 * Keyboard: arrows move and open/close, Enter toggles (on an open list that
 * shows only its first item, Enter shows the rest), Space picks.
 */
export function treeKey(key: string, item: TreeItem): TreeKeyAction {
  const branch = item.kind === "object" || item.kind === "array";
  switch (key) {
    case "ArrowDown":
      return "next";
    case "ArrowUp":
      return "prev";
    case "ArrowRight":
      return branch && !item.expanded ? "expand" : "next";
    case "ArrowLeft":
      return branch && item.expanded ? "collapse" : "prev";
    case "Enter":
      return item.hiddenItems > 0 ? "more" : branch ? "toggle" : null;
    case " ":
      return "pick";
    default:
      return null;
  }
}

/** What Space (or the row's button) does on an item in a mode. */
export function pickOf(
  item: TreeItem,
  mode: JsonTreeMode,
): "records" | "field" | "value" | null {
  if (mode === "records") return item.recordList ? "records" : null;
  if (mode === "fields") return item.kind === "leaf" ? "field" : null;
  return item.kind === "leaf" && item.value !== null ? "value" : null;
}

/** The server's cut of a long string: "<start>… (N characters)". */
const STRING_CUT = /… \(\d+ characters\)$/;

/** A leaf as text, with the server's cut suffix apart (shown as a marker). */
export function leafParts(value: Json): { text: string; cut: string | null } {
  if (typeof value !== "string") return { text: String(value), cut: null };
  const cut = STRING_CUT.exec(value);
  return cut
    ? { text: JSON.stringify(value.slice(0, cut.index)), cut: cut[0] }
    : { text: JSON.stringify(value), cut: null };
}

export interface JsonTreeProps {
  value: Json;
  /** The picked record list (records mode), highlighted. */
  recordPath: string | null;
  /** The suggested record list (records mode), highlighted until one is picked. */
  suggestedPath?: string | null;
  /** Ticked fields (fields mode), relative to the record. */
  fieldPaths: ReadonlySet<string>;
  /** Picked value (value mode). */
  valuePath?: string | null;
  mode: JsonTreeMode;
  onPickRecords?: (path: string) => void;
  onToggleField?: (path: string, on: boolean) => void;
  onPickValue?: (path: string) => void;
  label?: string;
  /** The tree's id (a step's issue links to it). */
  id?: string;
}

/** 32 px rows and controls, 44 px on phones (touch targets). */
const ROW = "min-h-8 max-phone:min-h-11";
const TOGGLE = cn(
  "grid size-8 shrink-0 place-items-center rounded-small text-ink-muted max-phone:size-11",
  "cursor-pointer hover:bg-fill hover:text-ink",
);

/**
 * The response as a tree (plan Task 23: tokens only, the keyboard as
 * before): a box of its own height that scrolls both ways, so a deep or
 * wide response and long values never widen the step. Rows keep one
 * line; the box scrolls sideways for a long one.
 */
export function JsonTree({
  value,
  recordPath,
  suggestedPath = null,
  fieldPaths,
  valuePath = null,
  mode,
  onPickRecords,
  onToggleField,
  onPickValue,
  label,
  id,
}: JsonTreeProps) {
  const t = useT("customApi");
  const [expanded, setExpanded] = useState(() => initiallyExpanded(value));
  const [showAll, setShowAll] = useState<Set<string>>(() => new Set());
  const [focused, setFocused] = useState("");
  const tree = useRef<HTMLUListElement>(null);
  const items = treeItems(value, expanded, showAll);

  const toggle = (path: string, open?: boolean) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (open ?? !next.has(path)) next.add(path);
      else next.delete(path);
      return next;
    });
  const pick = (item: TreeItem) => {
    const action = pickOf(item, mode);
    if (action === "records") onPickRecords?.(item.path);
    else if (action === "field")
      onToggleField?.(item.path, !fieldPaths.has(item.path));
    else if (action === "value") onPickValue?.(item.path);
  };
  const focus = (index: number) => {
    const target = items[Math.max(0, Math.min(items.length - 1, index))];
    if (!target) return;
    setFocused(target.path);
    tree.current
      ?.querySelector<HTMLElement>(`[data-path="${CSS.escape(target.path)}"]`)
      ?.focus();
  };
  const onKeyDown = (event: KeyboardEvent, item: TreeItem, index: number) => {
    const action = treeKey(event.key, item);
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    if (action === "next") focus(index + 1);
    else if (action === "prev") focus(index - 1);
    else if (action === "expand") toggle(item.path, true);
    else if (action === "collapse") toggle(item.path, false);
    else if (action === "toggle") toggle(item.path);
    else if (action === "more")
      setShowAll((current) => new Set(current).add(item.path));
    else pick(item);
  };
  const tabStop = items.some((item) => item.path === focused)
    ? focused
    : (items[0]?.path ?? "");

  return (
    <div
      data-slot="json-tree"
      className="max-h-96 min-w-0 overflow-auto overscroll-contain rounded-card border border-line bg-surface contain-inline-size"
    >
      <ul
        role="tree"
        id={id}
        aria-label={label ?? t("tree.label")}
        aria-multiselectable={mode === "fields" ? true : undefined}
        ref={tree}
        className="m-0 flex w-max min-w-full list-none flex-col p-1 text-[13px] leading-5"
      >
        {items.map((item, index) => {
          const branch = item.kind === "object" || item.kind === "array";
          const action = pickOf(item, mode);
          const highlighted =
            (mode === "records" &&
              item.recordList &&
              (recordPath === null
                ? item.path === suggestedPath
                : item.path === recordPath)) ||
            (mode === "value" && item.path === valuePath);
          const ticked = mode === "fields" && fieldPaths.has(item.path);
          const leaf = item.kind === "leaf" ? leafParts(item.value) : null;
          return (
            <li
              key={`${item.path}#${item.kind}`}
              role="treeitem"
              aria-level={item.depth + 1}
              aria-expanded={branch ? item.expanded : undefined}
              aria-selected={highlighted || ticked}
              tabIndex={item.path === tabStop ? 0 : -1}
              data-path={item.path}
              data-kind={item.kind}
              data-picked={highlighted || undefined}
              className={cn(
                ROW,
                "flex items-center gap-1.5 rounded-small pe-2 whitespace-nowrap text-ink",
                "outline-none focus-visible:focus-ring-inset",
                (highlighted || ticked) && "bg-subtle",
              )}
              style={{ paddingInlineStart: `${item.depth * 16 + 4}px` }}
              onFocus={() => setFocused(item.path)}
              onKeyDown={(event) => onKeyDown(event, item, index)}
            >
              {branch ? (
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={
                    item.expanded ? t("tree.collapse") : t("tree.expand")
                  }
                  className={TOGGLE}
                  onClick={() => toggle(item.path)}
                >
                  <Icon
                    name={item.expanded ? "chevron-down" : "chevron-right"}
                    size={14}
                  />
                </button>
              ) : (
                <span
                  aria-hidden="true"
                  className="size-8 shrink-0 max-phone:size-11"
                />
              )}
              {mode === "fields" && action === "field" ? (
                // The tree's own tick (the row is the treeitem, selected
                // when ticked): a small box, named by the field's path.
                <span
                  role="checkbox"
                  tabIndex={-1}
                  aria-checked={ticked}
                  aria-label={item.path}
                  className="grid size-8 shrink-0 cursor-pointer place-items-center max-phone:size-11"
                  onClick={() => onToggleField?.(item.path, !ticked)}
                >
                  <span
                    className={cn(
                      "grid size-5 place-items-center rounded-small border-[1.5px]",
                      ticked
                        ? "border-accent bg-accent text-on-accent"
                        : "border-ink-faint bg-surface",
                    )}
                  >
                    {ticked ? (
                      <Icon name="check" size={14} strokeWidth={2.5} />
                    ) : null}
                  </span>
                </span>
              ) : null}
              {item.label !== null ? (
                <span className="font-mono font-semibold">{item.label}</span>
              ) : null}
              {item.kind === "marker" ? (
                <span
                  data-slot="json-tree-marker"
                  className="font-mono text-ink-muted italic"
                >
                  {String(item.value)}
                </span>
              ) : leaf ? (
                <span
                  data-slot="json-tree-value"
                  className={cn(
                    "font-mono text-ink-muted",
                    item.value === null && "italic",
                  )}
                >
                  {leaf.text}
                  {leaf.cut ? (
                    <span data-slot="json-tree-marker" className="italic">
                      {" "}
                      {leaf.cut}
                    </span>
                  ) : null}
                </span>
              ) : (
                <span className="text-ink-muted">
                  {item.kind === "array"
                    ? t("tree.items", { count: item.size })
                    : t("tree.keys", { count: item.size })}
                </span>
              )}
              {action === "records" ||
              action === "value" ||
              item.hiddenItems > 0 ? (
                // The arrow keys and Space do this from the row; the
                // buttons are for a pointer (44 px on phones).
                <Actions className="shrink-0 flex-nowrap">
                  {action === "records" || action === "value" ? (
                    <Button
                      size="small"
                      variant={highlighted ? "primary" : "secondary"}
                      tabIndex={-1}
                      data-pick={item.path}
                      onClick={() => pick(item)}
                    >
                      {action === "records"
                        ? t("response.useAsRecords")
                        : t("paging.useValue")}
                    </Button>
                  ) : null}
                  {item.hiddenItems > 0 ? (
                    <Button
                      size="small"
                      variant="ghost"
                      tabIndex={-1}
                      onClick={() =>
                        setShowAll((current) => new Set(current).add(item.path))
                      }
                    >
                      {t("response.cut", { count: item.hiddenItems })}
                    </Button>
                  ) : null}
                </Actions>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
