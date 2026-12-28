// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "#components/dropdown-menu";
import { Modal } from "#components/modal";
import { Popover, PopoverContent, PopoverTrigger } from "#components/popover";

import { cleanup, mount, press, settle } from "../test/dom";

import type { DismissDetails } from "./layer-stack";

afterEach(cleanup);

/** What Base UI hands onOpenChange, reduced to what the stack reads. */
function details(reason: string, event: Event) {
  const value: DismissDetails & { canceled: boolean } = {
    reason,
    event,
    canceled: false,
    cancel() {
      value.canceled = true;
    },
  };
  return value;
}

describe("layers opened in one render (defaultOpen)", () => {
  it("stacks the inner one on top: one Escape closes it alone", async () => {
    const closed: string[] = [];
    const onOpenChange = (name: string) => (open: boolean) => {
      if (!open) closed.push(name);
    };
    await mount(
      <Modal
        open
        onOpenChange={onOpenChange("modal")}
        title="Share"
        closeLabel="Close"
      >
        <Popover defaultOpen onOpenChange={onOpenChange("popover")}>
          <PopoverTrigger>Details</PopoverTrigger>
          <PopoverContent aria-label="Details">
            <DropdownMenu defaultOpen onOpenChange={onOpenChange("menu")}>
              <DropdownMenuTrigger>Actions</DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem>Rename</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </PopoverContent>
        </Popover>
      </Modal>,
    );
    await settle(20);
    await press("Escape", {}, document.activeElement ?? document.body);
    expect(closed).toEqual(["menu"]);
    await press("Escape", {}, document.activeElement ?? document.body);
    expect(closed).toEqual(["menu", "popover"]);
  });
});

describe("the presses the stack follows", () => {
  /**
   * A fresh stack module, and a dismissal listener on the document that
   * was there before the stack's own (as Base UI's of a popup that
   * opened before any layer of the stack): it asks the stack about each
   * outside press.
   */
  async function setup(types: ("pointerdown" | "click")[]) {
    vi.resetModules();
    const stack = await import("./layer-stack");
    const answers: boolean[] = [];
    let asking: number | null = null;
    const early = (event: Event) => {
      if (asking !== null)
        answers.push(
          stack.layers.ignores(asking, details("outside-press", event)),
        );
    };
    for (const type of types) document.addEventListener(type, early, true);
    function Layer() {
      stack.useLayer(true);
      return null;
    }
    await mount(<Layer />);
    return {
      stack,
      answers,
      ask(id: number | null) {
        asking = id;
      },
      done() {
        for (const type of types)
          document.removeEventListener(type, early, true);
      },
    };
  }

  it("one press dismisses one layer, whichever listener came first", async () => {
    const { stack, answers, ask, done } = await setup(["pointerdown", "click"]);
    const flyout = stack.layers.open();
    const select = stack.layers.open();
    // The press's pointerdown closes the select…
    ask(select);
    await act(async () => {
      document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    });
    stack.layers.close(select);
    // …and its click must not also close the flyout below.
    ask(flyout);
    await act(async () => {
      document.body.dispatchEvent(
        new MouseEvent("click", { bubbles: true, detail: 1 }),
      );
    });
    expect(answers).toEqual([false, true]);
    stack.layers.close(flyout);
    done();
  });

  it("takes a click without a pointer (a key, a script) for a press of its own", async () => {
    const { stack, answers, ask, done } = await setup(["click"]);
    const flyout = stack.layers.open();
    const select = stack.layers.open();
    // A pointer press closed the select on its pointerdown.
    await act(async () => {
      document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    });
    expect(
      stack.layers.ignores(
        select,
        details("outside-press", new Event("pointerdown")),
      ),
    ).toBe(false);
    stack.layers.close(select);
    // That press's own click is ignored by the flyout below…
    ask(flyout);
    await act(async () => {
      document.body.dispatchEvent(
        new MouseEvent("click", { bubbles: true, detail: 1 }),
      );
    });
    // …but a click from the keyboard or a script is a press of its own.
    await act(async () => {
      document.body.dispatchEvent(
        new MouseEvent("click", { bubbles: true, detail: 0 }),
      );
    });
    expect(answers).toEqual([true, false]);
    stack.layers.close(flyout);
    done();
  });
});
