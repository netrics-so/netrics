// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { cleanup, click, mount } from "../test/dom";

import { InspectorSection } from "./inspector-section";

afterEach(cleanup);

const toggle = () =>
  document.querySelector<HTMLButtonElement>(
    '[data-slot="inspector-section-toggle"]',
  )!;
const content = () =>
  document.querySelector<HTMLElement>(
    '[data-slot="inspector-section-content"]',
  )!;

describe("InspectorSection", () => {
  it("collapsible opens and closes by its head and keeps actions outside the toggle", async () => {
    let removed = 0;
    await mount(
      <InspectorSection
        title="Column: Revenue"
        description="Number, 2 decimals"
        collapsible
        defaultOpen={false}
        actions={
          <button type="button" onClick={() => (removed += 1)}>
            Remove
          </button>
        }
      >
        <input aria-label="Label" />
      </InspectorSection>,
    );
    const head = toggle();
    // The toggle is a button inside the h3, named by the title.
    expect(head.closest("h3")).not.toBeNull();
    expect(head.textContent).toBe("Column: Revenue");
    expect(head.getAttribute("aria-expanded")).toBe("false");
    expect(head.getAttribute("aria-controls")).toBe(content().id);
    expect(content().hidden).toBe(true);

    await click(head);
    expect(head.getAttribute("aria-expanded")).toBe("true");
    expect(content().hidden).toBe(false);

    // A native <button>: Enter and Space press it (the browser's own
    // keys; jsdom does not run them, so the press is a click here).
    await click(head);
    expect(head.getAttribute("aria-expanded")).toBe("false");
    expect(content().hidden).toBe(true);

    // The actions are their own controls beside the toggle, not in it.
    const remove = [...document.querySelectorAll("button")].find(
      (b) => b.textContent === "Remove",
    )!;
    expect(head.contains(remove)).toBe(false);
    await click(remove);
    expect(removed).toBe(1);
    expect(head.getAttribute("aria-expanded")).toBe("false");
  });

  it("controlled: asks onOpenChange and shows what open says", async () => {
    const asked: boolean[] = [];
    function Page() {
      const [open, setOpen] = useState(true);
      return (
        <InspectorSection
          title="Top"
          collapsible
          open={open}
          onOpenChange={(next) => {
            asked.push(next);
            setOpen(next);
          }}
        >
          <p>Numerator</p>
        </InspectorSection>
      );
    }
    await mount(<Page />);
    expect(content().hidden).toBe(false);
    await click(toggle());
    expect(asked).toEqual([false]);
    expect(content().hidden).toBe(true);
  });

  it("not collapsible: a group named by its h3 heading, described, always open", async () => {
    await mount(
      <InspectorSection
        title="Rotation"
        description="How screens move through the slides."
        data-testid="rotation"
      >
        <p>Fields</p>
      </InspectorSection>,
    );
    const group = document.querySelector('[data-testid="rotation"]')!;
    expect(group.getAttribute("data-slot")).toBe("inspector-section");
    expect(group.getAttribute("role")).toBe("group");
    const heading = document.querySelector("h3")!;
    expect(heading.textContent).toBe("Rotation");
    expect(group.getAttribute("aria-labelledby")).toBe(heading.id);
    expect(
      document.getElementById(group.getAttribute("aria-describedby")!)
        ?.textContent,
    ).toBe("How screens move through the slides.");
    expect(toggle()).toBeNull();
    expect(content().hidden).toBe(false);
  });
});
