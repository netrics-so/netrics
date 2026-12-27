import { describe, expect, it } from "vitest";

import { dimensionOptions } from "./dimension-options";

/*
 * A dimension's Select options, the latest items' and the state widget's
 * one copy: the model's dimensions in its order, and a saved one the
 * model lost kept first, under its id, so it can be seen and replaced.
 */

const choices = [
  { id: "title", name: "Title" },
  { id: "city", name: "City" },
];

describe("dimensionOptions", () => {
  it("offers the model's dimensions in its order", () => {
    expect(dimensionOptions("city", choices)).toEqual([
      { value: "title", label: "Title" },
      { value: "city", label: "City" },
    ]);
    expect(dimensionOptions(undefined, choices)).toEqual([
      { value: "title", label: "Title" },
      { value: "city", label: "City" },
    ]);
  });

  it("keeps a saved dimension the model lost, first, under its id", () => {
    expect(dimensionOptions("country", choices)).toEqual([
      { value: "country", label: "country" },
      { value: "title", label: "Title" },
      { value: "city", label: "City" },
    ]);
  });
});
