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
});
