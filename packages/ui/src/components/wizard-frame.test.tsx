// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import { cleanup, mount } from "../test/dom";

import { WizardFrame } from "./wizard-frame";

afterEach(cleanup);

const follows = (a: Element, b: Element) =>
  !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

function frame(width?: "column" | "full", step?: string) {
  return (
    <WizardFrame
      title="Add source"
      description="Connect Stripe in four steps."
      back={<a href="/sources">Cancel</a>}
      stepper={<nav aria-label="Steps">steps</nav>}
      footer={
        <>
          <button type="button">Back</button>
          <button type="button">Continue</button>
        </>
      }
      footerStart={<button type="button">Save draft</button>}
      width={width}
      step={step}
    >
      <p>Step content</p>
    </WizardFrame>
  );
}

const slot = (name: string) =>
  document.querySelector<HTMLElement>(`[data-slot="${name}"]`)!;

describe("WizardFrame", () => {
  it("WizardFrame renders one h1, the footer after the content, and footerStart before the footer actions", async () => {
    await mount(frame());
    const headings = document.querySelectorAll("h1");
    expect(headings).toHaveLength(1);
    expect(headings[0]!.textContent).toBe("Add source");
    expect(document.body.textContent).toContain(
      "Connect Stripe in four steps.",
    );

    const root = slot("wizard-frame");
    const back = root.querySelector("a")!;
    const nav = root.querySelector("nav")!;
    const content = slot("wizard-body").querySelector("p")!;
    const footer = slot("wizard-footer");
    expect(content.textContent).toBe("Step content");
    // Back link, title, Stepper, content, footer: in that order.
    expect(follows(back, headings[0]!)).toBe(true);
    expect(follows(headings[0]!, nav)).toBe(true);
    expect(follows(nav, content)).toBe(true);
    expect(follows(content, footer)).toBe(true);
    expect(footer.contains(content)).toBe(false);

    const buttons = [...footer.querySelectorAll("button")].map(
      (button) => button.textContent,
    );
    expect(buttons).toEqual(["Save draft", "Back", "Continue"]);
    expect(slot("wizard-footer-start").textContent).toBe("Save draft");
    expect(slot("wizard-footer-actions").textContent).toBe("BackContinue");
  });

  it("without a title (inside a page with its own header) renders no heading or back link, and keeps the Stepper, step and footer", async () => {
    await mount(
      <WizardFrame
        stepper={<nav aria-label="Steps">steps</nav>}
        footer={<button type="button">Continue</button>}
      >
        <p>Step content</p>
      </WizardFrame>,
    );
    expect(document.querySelectorAll("h1")).toHaveLength(0);
    expect(document.querySelector('[data-slot="wizard-back"]')).toBeNull();
    const nav = slot("wizard-header").querySelector("nav")!;
    const content = slot("wizard-body").querySelector("p")!;
    expect(follows(nav, content)).toBe(true);
    expect(follows(content, slot("wizard-footer"))).toBe(true);
    expect(slot("wizard-footer-actions").textContent).toBe("Continue");
  });

  it("pins the footer to the bottom of the scroll container, reaching its edges", async () => {
    await mount(frame());
    const footer = slot("wizard-footer");
    expect(footer.className).toMatch(/\bsticky\b/);
    // The pinned bar's variables: flush with the container's edges.
    expect(footer.className).toContain("-mx-(--page-pad-x)");
    expect(footer.className).toContain("px-(--page-pad-x)");
  });

  it("sets the step in a column of at most 720 px, or full width", async () => {
    await mount(frame());
    expect(slot("wizard-body").className).toContain("max-w-180");
    expect(slot("wizard-frame").getAttribute("data-width")).toBe("column");
    await cleanup();
    await mount(frame("full"));
    expect(slot("wizard-body").className).not.toContain("max-w-180");
    expect(slot("wizard-frame").getAttribute("data-width")).toBe("full");
  });

  it("without footerStart renders no start slot", async () => {
    await mount(
      <WizardFrame
        title="Add source"
        back={<a href="/sources">Cancel</a>}
        stepper={null}
        footer={<button type="button">Continue</button>}
      >
        <p>Step</p>
      </WizardFrame>,
    );
    expect(document.querySelector('[data-slot="wizard-footer-start"]')).toBe(
      null,
    );
  });
});

describe("WizardFrame focus", () => {
  it("moves the focus to the h1 when the step changes, not on the first render", async () => {
    const { rerender } = await mount(frame("column", "connect"));
    const heading = document.querySelector("h1")!;
    expect(heading.tabIndex).toBe(-1);
    // Nothing is taken from the page on arrival.
    expect(document.activeElement).not.toBe(heading);

    // A step link was followed (its link is gone with the old step).
    document.querySelector<HTMLAnchorElement>("a")!.focus();
    await rerender(frame("column", "data"));
    expect(document.activeElement).toBe(document.querySelector("h1"));

    // The same step again (a re-render, typing in the step): no move.
    document.querySelector<HTMLAnchorElement>("a")!.focus();
    await rerender(frame("column", "data"));
    expect(document.activeElement?.tagName).toBe("A");
  });

  it("without step never moves the focus", async () => {
    const { rerender } = await mount(frame());
    document.querySelector<HTMLAnchorElement>("a")!.focus();
    await rerender(frame("full"));
    expect(document.activeElement?.tagName).toBe("A");
  });

  it("draws no focus ring on the heading (a reading position, not a control)", async () => {
    await mount(frame("column", "connect"));
    expect(document.querySelector("h1")!.className).toMatch(/\boutline-none\b/);
  });
});
