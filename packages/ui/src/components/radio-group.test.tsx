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
});
