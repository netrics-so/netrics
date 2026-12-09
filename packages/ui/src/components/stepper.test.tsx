// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";

import { cleanup, mount } from "../test/dom";

import { Stepper, type StepperStep } from "./stepper";

afterEach(cleanup);

const STEPS: StepperStep[] = [
  {
    id: "choose",
    label: "Choose source",
    state: "done",
    render: <a href="?step=choose" />,
  },
  { id: "connect", label: "Set up sign-in", state: "current" },
  { id: "data", label: "Choose data", state: "upcoming" },
  { id: "done", label: "Done", state: "upcoming" },
];

const GERMAN: StepperStep[] = [
  {
    id: "choose",
    label: "Quelle wählen",
    state: "done",
    render: <a href="?step=choose" />,
  },
  { id: "connect", label: "Anmeldung einrichten", state: "current" },
  { id: "data", label: "Daten auswählen", state: "upcoming" },
  { id: "done", label: "Fertig", state: "upcoming" },
];

/** The list's items, in order. */
const items = () => [...document.querySelectorAll("ol > li")];

/**
 * The text assistive technology reads for `element`: its text without
 * aria-hidden parts (the markers), whitespace collapsed. jsdom computes
 * no accessible names; the journeys check the browser's.
 */
function spoken(element: Element): string {
  const parts: string[] = [];
  const walk = (node: Node) => {
    if (node instanceof Element && node.getAttribute("aria-hidden") === "true")
      return;
    if (node.nodeType === Node.TEXT_NODE) parts.push(node.textContent ?? "");
    else for (const child of node.childNodes) walk(child);
  };
  walk(element);
  return parts.join(" ").replace(/\s+/g, " ").replace(/ ,/g, ",").trim();
}

const STATE_LABELS = {
  done: "completed",
  current: "current step",
  upcoming: "not yet available",
};

describe("Stepper", () => {
  it('a done step with render is a link, the current one has aria-current="step", an upcoming one is neither link nor button', async () => {
    await mount(
      <Stepper label="Steps" steps={STEPS} compactText="Step 2 of 4" />,
    );
    const nav = document.querySelector("nav")!;
    expect(nav.getAttribute("aria-label")).toBe("Steps");
    expect(items()).toHaveLength(4);

    const [done, current, upcoming, last] = items();
    const link = done!.querySelector("a")!;
    expect(link.getAttribute("href")).toBe("?step=choose");
    expect(link.textContent).toContain("Choose source");
    expect(link.getAttribute("data-slot")).toBe("stepper-link");

    const marked = document.querySelectorAll('[aria-current="step"]');
    expect(marked).toHaveLength(1);
    expect(current!.contains(marked[0]!)).toBe(true);
    expect(marked[0]!.textContent).toContain("Set up sign-in");
    expect(current!.querySelector("a, button")).toBeNull();

    for (const item of [upcoming!, last!]) {
      expect(item.querySelector("a, button, [role=link], [role=button]")).toBe(
        null,
      );
      // No aria-disabled on a generic span (assistive technology ignores
      // it there): an upcoming step says so in words (stateLabels).
      expect(item.querySelector("[aria-disabled]")).toBeNull();
      expect(
        item.querySelector('[data-slot="stepper-upcoming"]'),
      ).not.toBeNull();
      expect(item.querySelector("[tabindex]")).toBeNull();
    }
    // Only the done step can be followed.
    expect(document.querySelectorAll("a")).toHaveLength(1);
  });

  it("with stateLabels each step says its state in its name: done in the link's name, upcoming in words", async () => {
    await mount(
      <Stepper
        label="Steps"
        steps={STEPS}
        compactText="Step 2 of 4"
        stateLabels={STATE_LABELS}
      />,
    );
    const [done, current, upcoming, last] = items();
    expect(spoken(done!.querySelector("a")!)).toBe("Choose source, completed");
    expect(spoken(current!.querySelector('[aria-current="step"]')!)).toBe(
      "Set up sign-in, current step",
    );
    expect(spoken(upcoming!)).toBe("Choose data, not yet available");
    expect(spoken(last!)).toBe("Done, not yet available");
    // Hidden from sight, not from assistive technology.
    for (const text of document.querySelectorAll(
      '[data-slot="stepper-state"]',
    )) {
      expect(text.className).toMatch(/\bsr-only\b/);
      expect(text.getAttribute("aria-hidden")).toBeNull();
    }
  });

  it("without stateLabels, or without a current one, adds no state text", async () => {
    await mount(
      <Stepper
        label="Steps"
        steps={STEPS}
        compactText="Step 2 of 4"
        stateLabels={{ done: "completed", upcoming: "not yet available" }}
      />,
    );
    // aria-current already says it: no words unless asked for.
    expect(spoken(document.querySelector('[aria-current="step"]')!)).toBe(
      "Set up sign-in",
    );
    await cleanup();
    await mount(
      <Stepper label="Steps" steps={STEPS} compactText="Step 2 of 4" />,
    );
    expect(document.querySelector('[data-slot="stepper-state"]')).toBeNull();
    expect(spoken(document.querySelector("a")!)).toBe("Choose source");
  });

  it("a done step without render is plain text", () => {
    const html = renderToStaticMarkup(
      <Stepper
        label="Steps"
        steps={[
          { id: "a", label: "Choose source", state: "done" },
          { id: "b", label: "Set up sign-in", state: "current" },
        ]}
        compactText="Step 2 of 2"
      />,
    );
    expect(html).not.toMatch(/<a\b/);
    expect(html).not.toMatch(/<button\b/);
    expect(html).toMatch(/data-state="done"/);
  });

  it("the compact text and the current label are rendered for the phone form", () => {
    const html = renderToStaticMarkup(
      <Stepper label="Steps" steps={STEPS} compactText="Step 2 of 4" />,
    );
    const compact = html.match(
      /<p[^>]*data-slot="stepper-compact"[^>]*>(.*?)<\/p>/,
    );
    expect(compact).not.toBeNull();
    expect(compact![0]).toContain("Step 2 of 4");
    expect(compact![0]).toContain("Set up sign-in");
    // Shown below the phone breakpoint only; the list from it up.
    expect(compact![0]).toMatch(/class="[^"]*\bphone:hidden\b/);
    expect(html).toMatch(/<ol[^>]*class="[^"]*\bmax-phone:hidden\b/);
  });

  it('German step labels ("Anmeldung einrichten", "Daten auswählen") render without truncating classes on the list and with Truncate on each label', async () => {
    await mount(
      <Stepper label="Schritte" steps={GERMAN} compactText="Schritt 2 von 4" />,
    );
    const list = document.querySelector("ol")!;
    for (const element of [list, ...items()]) {
      expect(element.className).not.toMatch(
        /\b(truncate|overflow-hidden|whitespace-nowrap|text-ellipsis)\b/,
      );
    }
    for (const [index, item] of items().entries()) {
      const label = item.querySelector('[data-slot="truncate"]');
      expect(label, GERMAN[index]!.label).not.toBeNull();
      expect(label!.textContent).toBe(GERMAN[index]!.label);
    }
    // Each step can shrink, so four German labels fit a narrow row.
    for (const item of items()) expect(item.className).toMatch(/\bmin-w-0\b/);
    const compact = document.querySelector('[data-slot="stepper-compact"]')!;
    expect(compact.textContent).toContain("Schritt 2 von 4");
    expect(compact.textContent).toContain("Anmeldung einrichten");
    expect(compact.className).toMatch(/\bbreak-words\b/);
  });
});
