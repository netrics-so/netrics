import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Checkbox } from "./checkbox";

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
});
