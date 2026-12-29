// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { KeyboardEvent, PointerEvent } from "react";

import type { StudioAction, StudioSlide } from "@/lib/studio-document";

import { renderHook } from "../test-hook";
import { useSlideReorder } from "./use-slide-reorder";

// The rail's reorder: Alt+Arrow keys and
// the drag handle move a slide to the gap it is dropped in, and the moved
// slide keeps focus; Delete asks before deleting.

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const slide = (n: number): StudioSlide => ({
  id: ID(n),
  name: null,
  durationSeconds: null,
  enabled: true,
  background: null,
  logoImageId: null,
  scope: {},
  widgets: [],
});
const slides = [slide(1), slide(2), slide(3)];

const actions: StudioAction[] = [];
const deleting: string[] = [];
const input = (list: StudioSlide[] = slides) => ({
  slides: list,
  dispatch: (action: StudioAction) => actions.push(action),
  onRequestDelete: (id: string) => deleting.push(id),
});

const key = (name: string, altKey = false) => {
  const event = {
    key: name,
    altKey,
    preventDefault: vi.fn(),
  };
  return event as unknown as KeyboardEvent<HTMLButtonElement> & {
    preventDefault: ReturnType<typeof vi.fn>;
  };
};
const pointer = (clientY: number, button = 0) =>
  ({
    button,
    pointerId: 3,
    clientY,
    preventDefault: () => undefined,
    currentTarget: { setPointerCapture: () => undefined },
  }) as unknown as PointerEvent<HTMLSpanElement>;

let hook: Awaited<ReturnType<typeof mount>> | null = null;
async function mount(list: StudioSlide[] = slides) {
  const view = await renderHook(useSlideReorder, input(list));
  // The rail's rows, 40 px high from the top, and their buttons.
  list.forEach((entry, index) => {
    const item = document.createElement("li");
    item.getBoundingClientRect = () =>
      ({ top: index * 40, height: 40 }) as DOMRect;
    view.current().items.current.set(entry.id, item);
    const button = document.createElement("button");
    document.body.append(button);
    view.current().buttons.current.set(entry.id, button);
  });
  hook = view;
  return view;
}
beforeEach(() => {
  actions.length = 0;
  deleting.length = 0;
});
afterEach(async () => {
  await hook?.unmount();
  hook = null;
  document.body.replaceChildren();
});

const buttonOf = (view: Awaited<ReturnType<typeof mount>>, n: number) =>
  view.current().buttons.current.get(ID(n))!;

describe("useSlideReorder", () => {
  it("Alt+Arrow moves the slide by one, and it keeps focus in its new place", async () => {
    const view = await mount();
    const event = key("ArrowDown", true);
    await view.run(() => view.current().onItemKeyDown(event, 0));
    expect(event.preventDefault).toHaveBeenCalled();
    expect(actions).toEqual([{ type: "moveSlide", slideId: ID(1), to: 1 }]);
    // The editor's new order: the moved slide's button has the focus.
    await view.rerender(input([slides[1]!, slides[0]!, slides[2]!]));
    expect(document.activeElement).toBe(buttonOf(view, 1));
    await view.run(() => view.current().onItemKeyDown(key("ArrowUp", true), 2));
    expect(actions.at(-1)).toEqual({
      type: "moveSlide",
      slideId: ID(3),
      to: 1,
    });
  });

  it("a refused move (Alt+Up on the first slide) leaves no focus behind for a later edit", async () => {
    const view = await mount();
    // The reducer refuses: the order stays, `slides` is the same array.
    await view.run(() => view.current().onItemKeyDown(key("ArrowUp", true), 0));
    expect(actions).toEqual([{ type: "moveSlide", slideId: ID(1), to: -1 }]);
    await view.rerender(input(slides));
    // The person types in a field elsewhere; an unrelated edit comes.
    const field = document.createElement("input");
    document.body.append(field);
    field.focus();
    await view.rerender(
      input([{ ...slides[0]!, name: "A" }, ...slides.slice(1)]),
    );
    expect(document.activeElement).toBe(field);
  });

  it("a refused move leaves no focus behind also when the next change shifts that slide (a slide added before it)", async () => {
    const view = await mount();
    await view.run(() => view.current().onItemKeyDown(key("ArrowUp", true), 0));
    await view.rerender(input(slides));
    const field = document.createElement("input");
    document.body.append(field);
    field.focus();
    // Add slide puts a new one first: slide 1 is now second, which a move
    // down would have made it too.
    const added = slide(9);
    const button = document.createElement("button");
    document.body.append(button);
    view.current().buttons.current.set(added.id, button);
    await view.rerender(input([added, ...slides]));
    expect(document.activeElement).toBe(field);
  });

  it("a move the reducer took after a refused one still keeps the moved slide focused", async () => {
    const view = await mount();
    await view.run(() => view.current().onItemKeyDown(key("ArrowUp", true), 0));
    await view.rerender(input(slides));
    await view.run(() =>
      view.current().onItemKeyDown(key("ArrowDown", true), 0),
    );
    await view.rerender(input([slides[1]!, slides[0]!, slides[2]!]));
    expect(document.activeElement).toBe(buttonOf(view, 1));
  });

  it("Arrows, Home and End move the focus only", async () => {
    const view = await mount();
    await view.run(() => view.current().onItemKeyDown(key("ArrowDown"), 0));
    expect(document.activeElement).toBe(buttonOf(view, 2));
    await view.run(() => view.current().onItemKeyDown(key("End"), 1));
    expect(document.activeElement).toBe(buttonOf(view, 3));
    await view.run(() => view.current().onItemKeyDown(key("ArrowDown"), 2));
    expect(document.activeElement).toBe(buttonOf(view, 3));
    await view.run(() => view.current().onItemKeyDown(key("Home"), 2));
    expect(document.activeElement).toBe(buttonOf(view, 1));
    expect(actions).toEqual([]);
  });

  it("the handle drops a slide in the gap under the pointer", async () => {
    const view = await mount();
    await view.run(() => view.current().onHandleDown(pointer(20), 0));
    expect(view.current().drag).toMatchObject({
      slideId: ID(1),
      from: 0,
      insertAt: 0,
    });
    // Past the second row's middle (60): the gap before the third.
    await view.run(() => view.current().onHandleMove(pointer(70)));
    expect(view.current().drag?.insertAt).toBe(2);
    await view.run(() => view.current().onHandleUp());
    expect(view.current().drag).toBeNull();
    expect(actions).toEqual([{ type: "moveSlide", slideId: ID(1), to: 1 }]);
    // Below the last row: to the end.
    await view.run(() => view.current().onHandleDown(pointer(20), 0));
    await view.run(() => view.current().onHandleMove(pointer(200)));
    await view.run(() => view.current().onHandleUp());
    expect(actions.at(-1)).toEqual({
      type: "moveSlide",
      slideId: ID(1),
      to: 2,
    });
  });

  it("the gap follows the rows where they are now: the rail scrolled during the drag (#1455)", async () => {
    const view = await mount();
    await view.run(() => view.current().onHandleDown(pointer(20), 0));
    // The rail scrolls 80 px: the rows are now at -80, -40 and 0.
    slides.forEach((entry, index) => {
      view.current().items.current.get(entry.id)!.getBoundingClientRect = () =>
        ({ top: index * 40 - 80, height: 40 }) as DOMRect;
    });
    // At 30 px the pointer is under the third row's middle (20): the gap
    // after it, the end of the rail.
    await view.run(() => view.current().onHandleMove(pointer(30)));
    expect(view.current().drag?.insertAt).toBe(3);
    await view.run(() => view.current().onHandleUp());
    expect(actions).toEqual([{ type: "moveSlide", slideId: ID(1), to: 2 }]);
  });

  it("near the rail's bottom edge the rail scrolls, and the gap follows the rows it brings (#1455)", async () => {
    const frames: Array<() => void> = [];
    vi.stubGlobal("requestAnimationFrame", (run: () => void) => {
      frames.push(run);
      return frames.length;
    });
    vi.stubGlobal("cancelAnimationFrame", () => {});
    // Six rows of 40 px in a rail that shows 100 px of them and scrolls.
    const many = [1, 2, 3, 4, 5, 6].map(slide);
    const view = await renderHook(useSlideReorder, input(many));
    hook = view;
    const rail = document.createElement("div");
    rail.style.overflowY = "auto";
    Object.defineProperty(rail, "scrollHeight", { value: 240 });
    Object.defineProperty(rail, "clientHeight", { value: 100 });
    // As a browser does: no further than it has to show.
    let scrolled = 0;
    Object.defineProperty(rail, "scrollTop", {
      get: () => scrolled,
      set: (value: number) => {
        scrolled = Math.min(Math.max(value, 0), 140);
      },
    });
    rail.getBoundingClientRect = () =>
      ({ top: 0, bottom: 100, height: 100 }) as DOMRect;
    document.body.append(rail);
    many.forEach((entry, index) => {
      const item = document.createElement("li");
      item.getBoundingClientRect = () =>
        ({ top: index * 40 - rail.scrollTop, height: 40 }) as DOMRect;
      rail.append(item);
      view.current().items.current.set(entry.id, item);
    });
    await view.run(() => view.current().onHandleDown(pointer(20), 0));
    // At the bottom edge: the rail scrolls by frames, as far as it goes.
    await view.run(() => view.current().onHandleMove(pointer(98)));
    expect(view.current().drag?.insertAt).toBe(2);
    for (let count = 0; frames.length > 0 && count < 100; count += 1)
      await view.run(() => frames.shift()!());
    expect(rail.scrollTop).toBe(140);
    // The rows it brought: the pointer is now past the last row's middle
    // (5 × 40 + 20 − 140 = 80).
    expect(view.current().drag?.insertAt).toBe(6);
    await view.run(() => view.current().onHandleUp());
    expect(actions).toEqual([{ type: "moveSlide", slideId: ID(1), to: 5 }]);
    // The drag over: no frame comes for it.
    expect(frames).toEqual([]);
    vi.unstubAllGlobals();
  });

  it("a drop in its own place, or another button, moves nothing", async () => {
    const view = await mount();
    await view.run(() => view.current().onHandleDown(pointer(60, 2), 1));
    expect(view.current().drag).toBeNull();
    await view.run(() => view.current().onHandleDown(pointer(60), 1));
    await view.run(() => view.current().onHandleMove(pointer(75)));
    await view.run(() => view.current().onHandleUp());
    expect(actions).toEqual([]);
  });

  it("Delete selects the slide and asks; never for the only slide", async () => {
    const view = await mount();
    await view.run(() => view.current().onItemKeyDown(key("Delete"), 1));
    expect(actions).toEqual([
      { type: "selectSlide", slideId: ID(2) },
      { type: "selectWidget", widgetId: null },
    ]);
    expect(deleting).toEqual([ID(2)]);
    await view.rerender(input([slides[0]!]));
    await view.run(() => view.current().onItemKeyDown(key("Backspace"), 0));
    expect(deleting).toEqual([ID(2)]);
  });
});
