// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { cleanup, click, mount } from "../test/dom";

import { Checkbox } from "./checkbox";

afterEach(cleanup);

const noop = () => {};
const control = (html: string) =>
  html.match(/<[a-z]+[^>]*role="checkbox"[^>]*>/)?.[0] ?? "";

describe("Checkbox", () => {
  it("is a checkbox named by its visible label, inside a <label>", () => {
    const html = renderToStaticMarkup(
      <Checkbox
        checked
        onCheckedChange={noop}
        label="Include archived sources"
      />,
    );
    expect(html).toMatch(/^<label/);
    const box = control(html);
    expect(box).toContain('aria-checked="true"');
    const labelledBy = box.match(/aria-labelledby="([^"]*)"/)?.[1];
    expect(html).toMatch(
      new RegExp(`id="${labelledBy}"[^>]*>Include archived sources<`),
    );
  });

  it("unchecked, disabled and described", () => {
    const html = renderToStaticMarkup(
      <Checkbox
        checked={false}
        onCheckedChange={noop}
        label="x"
        description="Shown greyed out in lists"
        disabled
      />,
    );
    const box = control(html);
    expect(box).toContain('aria-checked="false"');
    expect(box).toContain('aria-disabled="true"');
    const describedBy = box.match(/aria-describedby="([^"]*)"/)?.[1];
    expect(html).toMatch(
      new RegExp(`id="${describedBy}"[^>]*>Shown greyed out in lists<`),
    );
  });

  it("is read-only: marked, not disabled", () => {
    const html = renderToStaticMarkup(
      <Checkbox checked onCheckedChange={noop} label="x" readOnly />,
    );
    expect(control(html)).toContain('aria-readonly="true"');
    expect(control(html)).not.toContain("aria-disabled");
  });

  it("works uncontrolled in a form: a named hidden checkbox", () => {
    const html = renderToStaticMarkup(
      <Checkbox defaultChecked name="archived" label="Include archived" />,
    );
    expect(control(html)).toContain('aria-checked="true"');
    expect(html).toMatch(/<input[^>]*name="archived"[^>]*checked=""/);
  });

  it("read-only: a muted box that keeps its 3:1 border, ticked in the muted ink", () => {
    const classes = (html: string) =>
      /class="([^"]*)"/.exec(control(html))?.[1]?.split(/\s+/) ?? [];
    const enabled = classes(
      renderToStaticMarkup(
        <Checkbox checked={false} onCheckedChange={noop} label="x" />,
      ),
    );
    const readOnly = classes(
      renderToStaticMarkup(
        <Checkbox checked={false} onCheckedChange={noop} label="x" readOnly />,
      ),
    );
    // The same classes (the state comes from data-readonly): a muted fill
    // only read-only applies, and no read-only border that would replace
    // the --ink-faint one (3:1 on the surfaces, tokens.test.ts).
    expect(readOnly).toEqual(enabled);
    expect(readOnly).toContain("shadow-[inset_0_0_0_1.5px_var(--ink-faint)]");
    expect(readOnly).toContain("data-readonly:not-data-checked:bg-fill");
    expect(readOnly.filter((c) => /^data-readonly:.*shadow/.test(c))).toEqual(
      [],
    );
    expect(readOnly).toContain("data-readonly:data-checked:bg-ink-muted");
  });

  it("read-only: a click on the box or its text changes nothing", async () => {
    const onCheckedChange = vi.fn();
    await mount(
      <Checkbox
        checked={false}
        onCheckedChange={onCheckedChange}
        label="Weekly digest"
        readOnly
      />,
    );
    const box = document.querySelector<HTMLElement>('[role="checkbox"]')!;
    expect(box.getAttribute("aria-readonly")).toBe("true");
    await click(box);
    await click(document.querySelector("label")!);
    expect(onCheckedChange).not.toHaveBeenCalled();
    expect(box.getAttribute("aria-checked")).toBe("false");
  });
});
