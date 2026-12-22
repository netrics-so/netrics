// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DataTableHandle } from "@netrics/ui/components/data-table";

import {
  useFocusAfterRemoval,
  useRowFocusAfterRemoval,
} from "./use-focus-after-removal";

/*
 * The layers' signal, under the test's control: while a layer "holds" the
 * focus, afterFocusReturn keeps its callback until giveBack() (the layer
 * has closed and put the focus back); with none holding it calls back at
 * once, as @netrics/ui's does.
 */
const layers = vi.hoisted(() => {
  const waiting = new Set<() => void>();
  return {
    holding: false,
    waiting,
    giveBack(to: HTMLElement | null) {
      layers.holding = false;
      to?.focus();
      for (const then of [...waiting]) {
        waiting.delete(then);
        then();
      }
    },
  };
});
vi.mock("@netrics/ui/lib/final-focus", () => ({
  afterFocusReturn(then: () => void) {
    if (!layers.holding) {
      then();
      return () => {};
    }
    layers.waiting.add(then);
    return () => layers.waiting.delete(then);
  },
}));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

type Item = { id: string };
let moveFocusAfter: (removed: string, next: string | null) => void = () => {};

function List({ items }: { items: Item[] }) {
  moveFocusAfter = useFocusAfterRemoval(
    items,
    (item) => item.id,
    (next) =>
      next
        ? document.querySelector<HTMLElement>(`[data-id="${next}"]`)
        : document.querySelector<HTMLElement>('[data-testid="new"]'),
  );
  return (
    <>
      <button type="button" data-testid="new">
        New
      </button>
      {items.map((item) => (
        <div key={item.id}>
          <a href={`#${item.id}`} data-id={item.id}>
            {item.id}
          </a>
          <button type="button" data-menu={item.id}>
            Actions
          </button>
        </div>
      ))}
      <input aria-label="Search" data-testid="search" />
    </>
  );
}

const A = { id: "a" };
const B = { id: "b" };
const C = { id: "c" };

let root: ReturnType<typeof createRoot> | null = null;
async function render(items: Item[]) {
  if (!root) {
    const container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  }
  await act(async () => root!.render(<List items={items} />));
}
const el = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const menuOf = (id: string) => el(`[data-menu="${id}"]`);
const linkOf = (id: string) => el(`[data-id="${id}"]`);
const seconds = (n: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(n * 1000);
  });

beforeEach(() => {
  vi.useFakeTimers();
  layers.holding = false;
  layers.waiting.clear();
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  document.body.innerHTML = "";
  vi.useRealTimers();
});

/** B deleted from its menu, with a layer (the question) still closing. */
async function deleteBWhileALayerCloses() {
  await render([A, B, C]);
  menuOf("b").focus();
  layers.holding = true;
  // The page's own focus sits in the closing layer meanwhile.
  (document.activeElement as HTMLElement | null)?.blur();
  moveFocusAfter("b", "c");
}

describe("useFocusAfterRemoval", () => {
  it("the close signal arrives late (seconds after the list): the focus moves then", async () => {
    await deleteBWhileALayerCloses();
    await render([A, C]);
    await seconds(5);
    expect(document.activeElement).toBe(document.body);
    // The layer gives the focus back to where it was opened from (gone
    // with B): Base UI then lands somewhere else, here the search field.
    await act(async () => layers.giveBack(el('[data-testid="search"]')));
    expect(document.activeElement).toBe(linkOf("c"));
  });

  it("the close signal arrives early (before the list): the focus moves with the list", async () => {
    await deleteBWhileALayerCloses();
    await act(async () => layers.giveBack(menuOf("b")));
    expect(document.activeElement).toBe(menuOf("b"));
    await seconds(3);
    await render([A, C]);
    // B's menu left with B; the next item takes the focus.
    expect(document.activeElement).toBe(linkOf("c"));
  });

  it("no layer at all: the move waits only for the list", async () => {
    await render([A, B, C]);
    menuOf("b").focus();
    moveFocusAfter("b", "c");
    expect(document.activeElement).toBe(menuOf("b"));
    await render([A, C]);
    expect(document.activeElement).toBe(linkOf("c"));
  });

  it("the close signal never arrives: nothing moves, and nothing is forced later", async () => {
    await deleteBWhileALayerCloses();
    await render([A, C]);
    await seconds(30);
    expect(document.activeElement).toBe(document.body);
    expect(layers.waiting.size).toBe(1);
    // Gone with the page: the wait is cancelled.
    await act(async () => root?.unmount());
    root = null;
    expect(layers.waiting.size).toBe(0);
  });

  it("is dropped when the list read again still holds the item", async () => {
    await deleteBWhileALayerCloses();
    await render([A, B, C]);
    await act(async () => layers.giveBack(menuOf("b")));
    await render([A, C]);
    expect(document.activeElement).toBe(document.body);
  });

  it("is dropped when the reader moved the focus after the layers gave it back", async () => {
    await deleteBWhileALayerCloses();
    await act(async () => layers.giveBack(menuOf("b")));
    el('[data-testid="search"]').focus();
    await render([A, C]);
    expect(document.activeElement).toBe(el('[data-testid="search"]'));
  });

  it("goes to the one before when the last item left, else to the primary action", async () => {
    await render([A, B]);
    menuOf("b").focus();
    moveFocusAfter("b", "a");
    await render([A]);
    expect(document.activeElement).toBe(linkOf("a"));

    menuOf("a").focus();
    moveFocusAfter("a", null);
    await render([]);
    expect(document.activeElement).toBe(el('[data-testid="new"]'));
  });

  it("a second removal replaces the first one's move", async () => {
    await deleteBWhileALayerCloses();
    moveFocusAfter("c", "a");
    expect(layers.waiting.size).toBe(1);
    await act(async () => layers.giveBack(null));
    await render([A, B]);
    expect(document.activeElement).toBe(linkOf("a"));
  });
});

describe("useRowFocusAfterRemoval", () => {
  /** A table's handle over the List's links (data-id) and menus. */
  const handle: { current: DataTableHandle } = {
    current: {
      rowKeys: () =>
        [...document.querySelectorAll<HTMLElement>("[data-id]")].map(
          (link) => link.dataset.id!,
        ),
      rowControl: (key, part = "link") =>
        document.querySelector<HTMLElement>(
          part === "link" ? `[data-id="${key}"]` : `[data-menu="${key}"]`,
        ),
    },
  };
  let row: ReturnType<typeof useRowFocusAfterRemoval<Item>> | null = null;
  function Rows({ items, part }: { items: Item[]; part?: "link" | "action" }) {
    row = useRowFocusAfterRemoval({
      table: handle,
      items,
      idOf: (item) => item.id,
      ...(part ? { part } : {}),
      fallback: () => document.querySelector('[data-testid="new"]'),
    });
    return <List items={items} />;
  }
  async function show(items: Item[], part?: "link" | "action") {
    if (!root) {
      const container = document.createElement("div");
      document.body.append(container);
      root = createRoot(container);
    }
    await act(async () => root!.render(<Rows items={items} part={part} />));
  }

  it("names the row after, else the one before, else none", async () => {
    await show([A, B, C]);
    expect(row!.neighbourOf("b")).toBe("c");
    expect(row!.neighbourOf("c")).toBe("b");
    expect(row!.neighbourOf("gone")).toBeNull();
    await show([A]);
    expect(row!.neighbourOf("a")).toBeNull();
  });

  it("moves the focus to the next row's control once the row has left", async () => {
    await show([A, B, C], "action");
    menuOf("b").focus();
    const next = row!.neighbourOf("b");
    row!.moveFocusAfter("b", next);
    await show([A, C], "action");
    expect(document.activeElement).toBe(menuOf("c"));
  });

  it("falls back when no row is left", async () => {
    await show([A]);
    linkOf("a").focus();
    row!.moveFocusAfter("a", row!.neighbourOf("a"));
    await show([]);
    expect(document.activeElement).toBe(el('[data-testid="new"]'));
  });
});
