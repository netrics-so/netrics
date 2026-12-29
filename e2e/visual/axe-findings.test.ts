import { describe, expect, it } from "vitest";

import { axeFindings } from "./axe-findings.ts";

const guard = {
  target: ["span[data-base-ui-focus-guard]"],
  html: '<span data-base-ui-focus-guard="" tabindex="0" aria-hidden="true">',
};
const button = {
  target: ["#save"],
  html: '<button id="save" aria-hidden="true">',
};

describe("axeFindings", () => {
  it("leaves out only aria-hidden-focus on Base UI's focus guards", () => {
    expect(
      axeFindings([
        { id: "aria-hidden-focus", help: "hidden focus", nodes: [guard] },
      ]),
    ).toEqual([]);
  });

  it("keeps aria-hidden-focus on every other node", () => {
    expect(
      axeFindings([
        {
          id: "aria-hidden-focus",
          help: "hidden focus",
          nodes: [guard, button],
        },
      ]),
    ).toEqual([
      { rule: "aria-hidden-focus", help: "hidden focus", nodes: ["#save"] },
    ]);
  });

  it("keeps every other rule's finding on a focus guard", () => {
    expect(
      axeFindings([{ id: "color-contrast", help: "contrast", nodes: [guard] }]),
    ).toEqual([
      {
        rule: "color-contrast",
        help: "contrast",
        nodes: ["span[data-base-ui-focus-guard]"],
      },
    ]);
  });

  it("knows a guard by its own tag, not by one inside it", () => {
    const wrapper = {
      target: ["#menu"],
      html: '<div id="menu" aria-hidden="true"><span data-base-ui-focus-guard="">',
    };
    expect(
      axeFindings([
        { id: "aria-hidden-focus", help: "hidden focus", nodes: [wrapper] },
      ]),
    ).toEqual([
      { rule: "aria-hidden-focus", help: "hidden focus", nodes: ["#menu"] },
    ]);
  });
});
