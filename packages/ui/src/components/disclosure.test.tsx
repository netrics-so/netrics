// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { cleanup, mount } from "../test/dom";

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

  it("defaultOpen opens it at first; the user then opens and closes it", async () => {
    await mount(
      <Disclosure label="Steps" defaultOpen>
        <p>One.</p>
      </Disclosure>,
    );
    expect(details().open).toBe(true);
    // Uncontrolled: the summary's click is the browser's own toggle.
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    summary().dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });

  it("open is controlled, as on the layers: the summary asks onOpenChange", async () => {
    const asked: boolean[] = [];
    const view = await mount(
      <Disclosure
        label="Steps"
        open={false}
        onOpenChange={(next) => asked.push(next)}
      >
        <p>One.</p>
      </Disclosure>,
    );
    expect(details().open).toBe(false);
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    await act(async () => summary().dispatchEvent(event));
    // The browser does not toggle it; the caller decides.
    expect(event.defaultPrevented).toBe(true);
    expect(asked).toEqual([true]);
    expect(details().open).toBe(false);
    await view.rerender(
      <Disclosure label="Steps" open onOpenChange={(next) => asked.push(next)}>
        <p>One.</p>
      </Disclosure>,
    );
    expect(details().open).toBe(true);
    await act(async () =>
      summary().dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true }),
      ),
    );
    expect(asked).toEqual([true, false]);
    // Turning false closes it, as a Modal's open does.
    await view.rerender(
      <Disclosure
        label="Steps"
        open={false}
        onOpenChange={(next) => asked.push(next)}
      >
        <p>One.</p>
      </Disclosure>,
    );
    expect(details().open).toBe(false);
  });

  it("a controlled one opened another way (find in page) asks too, and stays as open says", async () => {
    const asked: boolean[] = [];
    await mount(
      <Disclosure
        label="Steps"
        open={false}
        onOpenChange={(next) => asked.push(next)}
      >
        <p>One.</p>
      </Disclosure>,
    );
    await act(async () => {
      details().open = true;
      details().dispatchEvent(new Event("toggle"));
    });
    expect(asked).toEqual([true]);
    expect(details().open).toBe(false);
  });

  it("takes open or defaultOpen, never both, and open with onOpenChange (by type)", () => {
    const both = (
      // @ts-expect-error: controlled and uncontrolled at once
      <Disclosure label="Steps" open defaultOpen onOpenChange={() => {}}>
        <p>One.</p>
      </Disclosure>
    );
    const unheard = (
      // @ts-expect-error: a controlled open needs onOpenChange
      <Disclosure label="Steps" open>
        <p>One.</p>
      </Disclosure>
    );
    expect([both, unheard]).toHaveLength(2);
  });

  it("turns its chevron for its own open state, also nested in an open one", async () => {
    await mount(
      <Disclosure label="Outer" defaultOpen>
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

  it("flush: its content starts at the summary's edge, not under its label", async () => {
    await mount(
      <>
        <Disclosure label="Add widget" defaultOpen flush>
          <p>Tiles</p>
        </Disclosure>
        <Disclosure label="Steps" defaultOpen>
          <p>Steps</p>
        </Disclosure>
      </>,
    );
    const [flush, indented] = [
      ...document.querySelectorAll<HTMLElement>(
        '[data-slot="disclosure-content"]',
      ),
    ].map((content) => content.className.split(/\s+/));
    // The summary's own padding (14 px), not the chevron's indent (40 px).
    expect(flush).toContain("ps-3.5");
    expect(flush).not.toContain("ps-10");
    expect(indented).toContain("ps-10");
  });
});
