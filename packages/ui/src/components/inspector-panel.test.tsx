// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import { cleanup, mount } from "../test/dom";

import { InspectorPanel } from "./inspector-panel";

afterEach(cleanup);

const slot = (name: string) =>
  document.querySelector<HTMLElement>(`[data-slot="${name}"]`);

describe("InspectorPanel", () => {
  it("the footer is outside the scrolling body", async () => {
    await mount(
      <InspectorPanel
        title="Bar chart"
        notes={<p>Content changes apply in every format.</p>}
        footer={<button type="button">Done</button>}
      >
        <input aria-label="Title" />
      </InspectorPanel>,
    );
    const panel = slot("inspector-panel")!;
    const body = slot("inspector-panel-body")!;
    const footer = slot("inspector-panel-footer")!;
    const notes = slot("inspector-panel-notes")!;
    // The body is the one part that scrolls; it fills what is left.
    expect(body.className.split(/\s+/)).toEqual(
      expect.arrayContaining(["overflow-y-auto", "min-h-0", "flex-1"]),
    );
    expect(body.querySelector("input")).not.toBeNull();
    // Footer and notes are the panel's own rows, never inside the body.
    expect(body.contains(footer)).toBe(false);
    expect(body.contains(notes)).toBe(false);
    expect(footer.parentElement).toBe(panel);
    expect(panel.lastElementChild).toBe(footer);
    expect(footer.className.split(/\s+/)).toContain("shrink-0");
    expect(footer.textContent).toBe("Done");
    // The panel fills its region's height and lays its rows in a column.
    expect(panel.className.split(/\s+/)).toEqual(
      expect.arrayContaining(["flex", "flex-col", "h-full", "min-h-0"]),
    );
  });

  it("title is the h2 and description its description", async () => {
    await mount(
      <InspectorPanel
        title="Bar chart"
        description="Column 5, row 2 · 4 × 3"
        icon="dashboard"
        actions={<button type="button">More</button>}
        data-testid="inspector"
      >
        <p>Body</p>
      </InspectorPanel>,
    );
    const heading = document.querySelector("h2")!;
    expect(heading.textContent).toBe("Bar chart");
    const panel = slot("inspector-panel")!;
    expect(panel.getAttribute("data-testid")).toBe("inspector");
    expect(panel.getAttribute("role")).toBe("group");
    expect(panel.getAttribute("aria-labelledby")).toBe(heading.id);
    const described = document.getElementById(
      panel.getAttribute("aria-describedby")!,
    )!;
    expect(described.textContent).toBe("Column 5, row 2 · 4 × 3");
    // The icon is decoration; the actions sit in the head, after the title.
    const head = slot("inspector-panel-head")!;
    expect(head.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    const actions = slot("inspector-panel-actions")!;
    expect(head.contains(actions)).toBe(true);
    expect(actions.textContent).toBe("More");
  });

  it("without notes, description or footer renders none of their parts", async () => {
    await mount(
      <InspectorPanel title="Slide 3">
        <p>Body</p>
      </InspectorPanel>,
    );
    expect(slot("inspector-panel-notes")).toBeNull();
    expect(slot("inspector-panel-footer")).toBeNull();
    expect(slot("inspector-panel")!.hasAttribute("aria-describedby")).toBe(
      false,
    );
  });
});
