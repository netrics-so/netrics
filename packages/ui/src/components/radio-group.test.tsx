import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { RadioGroup } from "./radio-group";

const noop = () => {};
const OPTIONS = [
  { value: "all", label: "All projects" },
  {
    value: "some",
    label: "Selected projects",
    description: "Only dashboards in these projects can use the source.",
  },
];

describe("RadioGroup", () => {
  it("is a radiogroup named by its visible label, one radio checked", () => {
    const html = renderToStaticMarkup(
      <RadioGroup
        label="Access"
        options={OPTIONS}
        value="some"
        onValueChange={noop}
      />,
    );
    const group = html.match(/<[a-z]+[^>]*role="radiogroup"[^>]*>/)?.[0] ?? "";
    const labelledBy = group.match(/aria-labelledby="([^"]*)"/)?.[1];
    expect(html).toMatch(new RegExp(`id="${labelledBy}"[^>]*>Access<`));
    const radios = [...html.matchAll(/<[a-z]+[^>]*role="radio"[^>]*>/g)].map(
      (m) => m[0],
    );
    expect(radios).toHaveLength(2);
    expect(
      radios.filter((r) => r.includes('aria-checked="true"')),
    ).toHaveLength(1);
  });

  it("puts the description under the label, before the options, with descriptionPlacement start", () => {
    const html = (placement?: "start" | "end") =>
      renderToStaticMarkup(
        <RadioGroup
          label="Widget Downloads"
          description="You and the template both changed this."
          descriptionPlacement={placement}
          options={OPTIONS}
          value={null}
          onValueChange={noop}
        />,
      );
    const before = (markup: string) =>
      markup.indexOf("You and the template") <
      markup.indexOf('role="radiogroup"');
    expect(before(html("start"))).toBe(true);
    expect(before(html())).toBe(false);
    expect(before(html("end"))).toBe(false);
    // Still the group's description, wherever it stands.
    const start = html("start");
    const describedBy = start
      .match(/role="radiogroup"[^>]*/)?.[0]
      .match(/aria-describedby="([^"]*)"/)?.[1];
    expect(start).toMatch(
      new RegExp(`id="${describedBy}"[^>]*>You and the template`),
    );
  });

  it("names each radio by its label and links its description", () => {
    const html = renderToStaticMarkup(
      <RadioGroup
        label="Access"
        options={OPTIONS}
        value="all"
        onValueChange={noop}
      />,
    );
    const radios = [...html.matchAll(/<[a-z]+[^>]*role="radio"[^>]*>/g)].map(
      (m) => m[0],
    );
    const second = radios[1]!;
    const labelledBy = second.match(/aria-labelledby="([^"]*)"/)?.[1];
    const describedBy = second.match(/aria-describedby="([^"]*)"/)?.[1];
    expect(html).toMatch(
      new RegExp(`id="${labelledBy}"[^>]*>Selected projects<`),
    );
    expect(html).toMatch(
      new RegExp(`id="${describedBy}"[^>]*>Only dashboards in these projects`),
    );
    expect(radios[0]).not.toContain("aria-describedby");
  });

  it("can be disabled", () => {
    const html = renderToStaticMarkup(
      <RadioGroup
        label="Access"
        options={OPTIONS}
        value="all"
        onValueChange={noop}
        disabled
      />,
    );
    const radios = [...html.matchAll(/<[a-z]+[^>]*role="radio"[^>]*>/g)].map(
      (m) => m[0],
    );
    for (const radio of radios) expect(radio).toContain('aria-disabled="true"');
  });

  it("is read-only: every radio marked, none disabled", () => {
    const html = renderToStaticMarkup(
      <RadioGroup
        label="Access"
        options={OPTIONS}
        value="all"
        onValueChange={noop}
        readOnly
      />,
    );
    const radios = [...html.matchAll(/<[a-z]+[^>]*role="radio"[^>]*>/g)].map(
      (m) => m[0],
    );
    for (const radio of radios) {
      expect(radio).toContain("data-readonly");
      expect(radio).not.toContain("aria-disabled");
    }
  });

  it("works uncontrolled in a form: named hidden radios, the default checked", () => {
    const html = renderToStaticMarkup(
      <RadioGroup
        label="Access"
        options={OPTIONS}
        defaultValue="some"
        name="access"
      />,
    );
    expect(html).toMatch(/<input[^>]*name="access"[^>]*value="all"/);
    expect(html).toMatch(
      /<input[^>]*name="access"[^>]*checked=""[^>]*value="some"/,
    );
  });

  it("disables a single option", () => {
    const html = renderToStaticMarkup(
      <RadioGroup
        label="Access"
        options={[OPTIONS[0]!, { ...OPTIONS[1]!, disabled: true }]}
        value="all"
        onValueChange={noop}
      />,
    );
    const radios = [...html.matchAll(/<[a-z]+[^>]*role="radio"[^>]*>/g)].map(
      (m) => m[0],
    );
    expect(radios[0]).not.toContain("aria-disabled");
    expect(radios[1]).toContain('aria-disabled="true"');
  });

  it("links the description, or the error instead, to the group", () => {
    const withDescription = renderToStaticMarkup(
      <RadioGroup
        label="Access"
        options={OPTIONS}
        value="all"
        onValueChange={noop}
        description="Who may change it."
      />,
    );
    const group = (html: string) =>
      html.match(/<[a-z]+[^>]*role="radiogroup"[^>]*>/)?.[0] ?? "";
    const descriptionId = group(withDescription).match(
      /aria-describedby="([^"]*)"/,
    )?.[1];
    expect(withDescription).toMatch(
      new RegExp(`id="${descriptionId}"[^>]*>Who may change it\\.<`),
    );
    const error = renderToStaticMarkup(
      <RadioGroup
        label="Access"
        options={OPTIONS}
        value="all"
        onValueChange={noop}
        description="Who may change it."
        error="Choose who can edit."
      />,
    );
    expect(group(error)).toContain('aria-invalid="true"');
    const errorId = group(error).match(/aria-describedby="([^"]*)"/)?.[1];
    expect(error).toMatch(new RegExp(`id="${errorId}"[^>]*aria-live="polite"`));
    expect(error).toContain("Choose who can edit.");
    expect(error).not.toContain("Who may change it.");
  });

  it("marks an error in another language with lang, as Field", () => {
    const html = renderToStaticMarkup(
      <RadioGroup
        label="Zugriff"
        options={OPTIONS}
        value="all"
        onValueChange={noop}
        error="vendor not found"
        errorLang="en"
      />,
    );
    expect(html).toMatch(/<span[^>]*lang="en"[^>]*>vendor not found<\/span>/);
  });

  it("checks nothing while the value is null (the shared choice contract)", () => {
    const html = renderToStaticMarkup(
      <RadioGroup
        label="Zugriff"
        options={OPTIONS}
        value={null}
        onValueChange={noop}
      />,
    );
    expect(html).not.toContain('aria-checked="true"');
    const both = (
      // @ts-expect-error: controlled and uncontrolled at once
      <RadioGroup
        label="Zugriff"
        options={OPTIONS}
        value="all"
        defaultValue="all"
        onValueChange={noop}
      />
    );
    expect(both).toBeTruthy();
  });
});
