import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Switch } from "./switch";

const noop = () => {};

/** The opening tag of the element with role="switch". */
const control = (html: string) =>
  html.match(/<[a-z]+[^>]*role="switch"[^>]*>/)?.[0] ?? "";

describe("Switch", () => {
  it('renders role="switch" with aria-checked', () => {
    const on = renderToStaticMarkup(
      <Switch checked onCheckedChange={noop} label="Alert me" />,
    );
    expect(control(on)).toContain('aria-checked="true"');
    const off = renderToStaticMarkup(
      <Switch checked={false} onCheckedChange={noop} label="Alert me" />,
    );
    expect(control(off)).toContain('aria-checked="false"');
  });

  it("is named by its visible label and described by its description", () => {
    const html = renderToStaticMarkup(
      <Switch
        checked
        onCheckedChange={noop}
        label="Alert me when a sync fails"
        description="Email and in-app notification"
      />,
    );
    const sw = control(html);
    const labelledBy = sw.match(/aria-labelledby="([^"]*)"/)?.[1];
    const describedBy = sw.match(/aria-describedby="([^"]*)"/)?.[1];
    expect(html).toMatch(
      new RegExp(`id="${labelledBy}"[^>]*>Alert me when a sync fails<`),
    );
    expect(html).toMatch(
      new RegExp(`id="${describedBy}"[^>]*>Email and in-app notification<`),
    );
    // The whole row is a <label>: clicking the text toggles.
    expect(html).toMatch(/^<label/);
  });

  it("can be disabled", () => {
    const html = renderToStaticMarkup(
      <Switch checked onCheckedChange={noop} label="x" disabled />,
    );
    expect(control(html)).toContain('aria-disabled="true"');
  });

  it("is read-only: marked, not disabled", () => {
    const html = renderToStaticMarkup(
      <Switch checked onCheckedChange={noop} label="x" readOnly />,
    );
    expect(control(html)).toContain('aria-readonly="true"');
    expect(control(html)).not.toContain("aria-disabled");
  });

  it("works uncontrolled in a form: a named hidden checkbox", () => {
    const on = renderToStaticMarkup(
      <Switch defaultChecked name="alert" label="Alert me" />,
    );
    expect(control(on)).toContain('aria-checked="true"');
    expect(on).toMatch(
      /<input[^>]*type="checkbox"[^>]*name="alert"[^>]*checked=""/,
    );
    const off = renderToStaticMarkup(<Switch name="alert" label="Alert me" />);
    expect(off).toMatch(/<input[^>]*name="alert"/);
    expect(off).not.toMatch(/<input[^>]*checked=""/);
  });
});
