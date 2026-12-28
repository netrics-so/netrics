// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Actions } from "#components/actions";
import { Button } from "#components/button";
import { Field } from "#components/field";
import { Input } from "#components/input";
import { cleanup, mount, settle } from "../test/dom";

/** Label rows by their text: their height as the layout would give it. */
let heights: Record<string, number> = {};
let observers: (() => void)[] = [];

beforeEach(() => {
  heights = { Name: 20, Value: 20 };
  observers = [];
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private callback: () => void) {
        observers.push(() => this.callback());
      }
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    function (this: Element) {
      const height = heights[this.textContent ?? ""] ?? 0;
      return { height } as DOMRect;
    },
  );
});

afterEach(async () => {
  await cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const row = (
  <div>
    <Field label="Name">
      <Input />
    </Field>
    <Field label="Value">
      <Input />
    </Field>
    <Actions besideFields>
      <Button>Remove</Button>
    </Actions>
  </div>
);

const space = () =>
  document.querySelector<HTMLElement>('[data-slot="actions-label-space"]')!;

describe("Actions besideFields", () => {
  it("its label space is as tall as the tallest label beside it (a label that wraps)", async () => {
    heights.Value = 40;
    await mount(row);
    expect(space().style.height).toBe("40px");
  });

  it("follows a label that wraps later (the row narrows)", async () => {
    await mount(row);
    expect(space().style.height).toBe("20px");
    heights.Name = 60;
    for (const resize of observers) resize();
    await settle();
    expect(space().style.height).toBe("60px");
  });

  it("without Fields beside it, one line of the label's look", async () => {
    await mount(
      <div>
        <Actions besideFields>
          <Button>Remove</Button>
        </Actions>
      </div>,
    );
    expect(space().style.height).toBe("");
  });
});
