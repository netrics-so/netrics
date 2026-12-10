// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import { cleanup, mount } from "../test/dom";

import { Checkbox } from "./checkbox";
import { Field } from "./field";
import { FieldGroup } from "./field-group";
import { Input } from "./input";

afterEach(cleanup);

const group = () =>
  document.querySelector<HTMLFieldSetElement>('[data-slot="field-group"]')!;
const legend = () =>
  document.querySelector<HTMLElement>('[data-slot="field-group-label"]')!;
const describedBy = (element: Element) =>
  (element.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent)
    .join(" ");

describe("FieldGroup", () => {
  it("is a fieldset named by its legend, in Field's label look", async () => {
    await mount(
      <>
        <Field label="Name">
          <Input />
        </Field>
        <FieldGroup label="Checks" optionalLabel="optional">
          <Checkbox label="Signups" />
        </FieldGroup>
      </>,
    );
    expect(group().tagName).toBe("FIELDSET");
    expect(legend().tagName).toBe("LEGEND");
    expect(legend().textContent).toBe("Checks optional");
    expect(legend().querySelector("span")?.textContent).toBe("optional");
    // The same classes as Field's label.
    const label = document.querySelector("label[for]")!;
    for (const name of label.className.split(" "))
      expect(legend().className).toContain(name);
  });

  it("describes the group with its description, then with its error", async () => {
    const view = await mount(
      <FieldGroup label="Checks" description="At most 2 entries.">
        <Checkbox label="Signups" />
      </FieldGroup>,
    );
    expect(describedBy(group())).toBe("At most 2 entries.");
    expect(group().hasAttribute("aria-invalid")).toBe(false);
    await view.rerender(
      <FieldGroup
        label="Checks"
        description="At most 2 entries."
        error="Add at least one check."
      >
        <Checkbox label="Signups" />
      </FieldGroup>,
    );
    expect(describedBy(group())).toBe("Add at least one check.");
    expect(group().getAttribute("aria-invalid")).toBe("true");
    expect(group().dataset.invalid).toBe("true");
  });

  it("hands the description ids to a control that wants them", async () => {
    await mount(
      <FieldGroup label="Private key" description="The .p8 file.">
        {(ids) => (
          <button type="button" aria-describedby={ids}>
            Choose the file…
          </button>
        )}
      </FieldGroup>,
    );
    expect(describedBy(document.querySelector("button")!)).toBe(
      "The .p8 file.",
    );
  });

  it("disabled: disables the native controls inside and dims the label", async () => {
    await mount(
      <FieldGroup label="Checks" disabled>
        <input aria-label="URL" />
      </FieldGroup>,
    );
    expect(group().disabled).toBe(true);
    expect(group().dataset.disabled).toBe("true");
    expect(document.querySelector("input")!.matches(":disabled")).toBe(true);
    expect(legend().className).toContain("opacity-45");
  });

  it("passes native attributes to the fieldset, keeping its own description", async () => {
    await mount(
      <>
        <p id="why">Why.</p>
        <FieldGroup
          label="Checks"
          description="At most 2 entries."
          data-testid="checks"
          aria-describedby="why"
          id="g"
        >
          <Checkbox label="Signups" />
        </FieldGroup>
      </>,
    );
    expect(group().getAttribute("data-testid")).toBe("checks");
    expect(group().id).toBe("g");
    expect(describedBy(group())).toBe("Why. At most 2 entries.");
  });
});
