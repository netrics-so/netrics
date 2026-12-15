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

  it("stepperWidth full lets the Stepper span the frame; the title and the step keep the 720 px column", async () => {
    await mount(
      <WizardFrame
        title="Build a custom API"
        back={<a href="/custom-apis">Custom APIs</a>}
        stepper={<nav aria-label="Steps">steps</nav>}
        footer={<button type="button">Continue</button>}
        stepperWidth="full"
      >
        <p>Step content</p>
      </WizardFrame>,
    );
    const header = slot("wizard-header");
    expect(header.className).not.toContain("max-w-180");
    expect(header.dataset.stepperWidth).toBe("full");
    expect(document.querySelector("h1")!.parentElement!.className).toContain(
      "max-w-180",
    );
    expect(slot("wizard-body").className).toContain("max-w-180");
  });

  it("by default the whole header keeps to the column", async () => {
    await mount(frame());
    expect(slot("wizard-header").className).toContain("max-w-180");
  });

  it("types: a titled frame needs its way out; no description without a title", () => {
    const stepper = <nav aria-label="Steps">steps</nav>;
    const footer = <button type="button">Continue</button>;
    const titled = (
      // @ts-expect-error A titled frame without `back` (its way out).
      <WizardFrame title="Add source" stepper={stepper} footer={footer}>
        x
      </WizardFrame>
    );
    const described = (
      // @ts-expect-error A description without a title would be dropped.
      <WizardFrame description="Lost" stepper={stepper} footer={footer}>
        x
      </WizardFrame>
    );
    void titled;
    void described;
    expect(true).toBe(true);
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

describe("WizardFrame without actions", () => {
  it("renders no footer bar while there is nothing in it (a step whose actions are its own)", async () => {
    const { rerender } = await mount(
      <WizardFrame
        title="Update App portfolio"
        back={<a href="/dashboards">Back</a>}
        stepper={null}
        footer={null}
        footerStart={null}
      >
        <p>Step</p>
      </WizardFrame>,
    );
    expect(document.querySelector('[data-slot="wizard-footer"]')).toBe(null);
    // An action at the start alone still gets the bar.
    await rerender(
      <WizardFrame
        title="Update App portfolio"
        back={<a href="/dashboards">Back</a>}
        stepper={null}
        footer={null}
        footerStart={<a href="/apps">Change apps</a>}
      >
        <p>Step</p>
      </WizardFrame>,
    );
    expect(slot("wizard-footer")).not.toBe(null);
    expect(
      document.querySelector('[data-slot="wizard-footer-start"]'),
    ).not.toBe(null);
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
