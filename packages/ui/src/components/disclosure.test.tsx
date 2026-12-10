// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import { cleanup, click, mount } from "../test/dom";

import { Disclosure } from "./disclosure";

afterEach(cleanup);

const summary = () =>
  document.querySelector<HTMLElement>('[data-slot="disclosure-summary"]')!;
const details = () =>
  document.querySelector<HTMLDetailsElement>('[data-slot="disclosure"]')!;

describe("Disclosure", () => {
  it("is a details element named by its summary, closed by default", async () => {
    await mount(
      <Disclosure label="How to create the token">
        <ol>
          <li>Open the settings.</li>
        </ol>
      </Disclosure>,
    );
    expect(details().tagName).toBe("DETAILS");
    expect(details().open).toBe(false);
    expect(summary().tagName).toBe("SUMMARY");
    expect(summary().textContent).toBe("How to create the token");
    // The chevron is decoration.
    expect(summary().querySelector("svg")?.getAttribute("aria-hidden")).toBe(
      "true",
    );
    expect(details().textContent).toContain("Open the settings.");
  });

  it("opens with open, and again when it turns true", async () => {
    const view = await mount(
      <Disclosure label="Steps" open>
        <p>One.</p>
      </Disclosure>,
    );
    expect(details().open).toBe(true);
    // The user closes it; it stays closed while open stays true.
    await click(summary());
    details().open = false;
    await view.rerender(
      <Disclosure label="Steps" open>
        <p>One.</p>
      </Disclosure>,
    );
    expect(details().open).toBe(false);
    await view.rerender(
      <Disclosure label="Steps" open={false}>
        <p>One.</p>
      </Disclosure>,
    );
    await view.rerender(
      <Disclosure label="Steps" open>
        <p>One.</p>
      </Disclosure>,
    );
    expect(details().open).toBe(true);
  });

  it("turns its chevron for its own open state, also nested in an open one", async () => {
    await mount(
      <Disclosure label="Outer" open>
        <Disclosure label="Inner">
          <p>One.</p>
        </Disclosure>
      </Disclosure>,
    );
    const [outer, inner] = [
      ...document.querySelectorAll<HTMLDetailsElement>(
        '[data-slot="disclosure"]',
      ),
    ];
    expect(outer!.open).toBe(true);
    expect(inner!.open).toBe(false);
    // A named group: the inner chevron reads the inner details only.
    expect(inner!.className).toContain("group/disclosure");
    const chevron = inner!.querySelector("summary svg")!;
    expect(chevron.getAttribute("class")).toContain(
      "group-open/disclosure:rotate-90",
    );
    expect(chevron.getAttribute("class")).not.toMatch(/(^| )group-open:/);
  });

  it("passes native attributes to its summary", async () => {
    await mount(
      <Disclosure
        label="Steps"
        data-testid="guide"
        aria-describedby="why"
        id="g"
      >
        <p>One.</p>
      </Disclosure>,
    );
    expect(summary().getAttribute("data-testid")).toBe("guide");
    expect(summary().getAttribute("aria-describedby")).toBe("why");
    expect(summary().id).toBe("g");
  });

  it("keeps a long unbroken label inside its box", async () => {
    await mount(
      <Disclosure label={"x".repeat(200)}>
        <p>One.</p>
      </Disclosure>,
    );
    const text = summary().querySelector("span")!;
    expect(text.className).toContain("break-words");
    expect(text.className).toContain("min-w-0");
    // A finger's target.
    expect(summary().className).toContain("min-h-11");
  });
});
