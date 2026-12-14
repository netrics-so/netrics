// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { cleanup, click, mount, press, settle } from "../test/dom";

import { Combobox } from "./combobox";
import { Field } from "./field";

afterEach(cleanup);

const DATASETS = [
  { value: "a", label: "Visitors by country", description: "Website" },
  { value: "b", label: "Visitors by country", description: "Shop analytics" },
  { value: "c", label: "Größe", description: "Manual" },
];

const trigger = () =>
  document.querySelector<HTMLElement>('[data-slot="combobox-trigger"]')!;
const search = () =>
  document.querySelector<HTMLInputElement>('[data-slot="combobox-search"]');
const options = () => [
  ...document.querySelectorAll<HTMLElement>('[role="option"]'),
];
const nameOf = (option: HTMLElement) =>
  option.querySelector('[data-slot="combobox-item-label"]')?.textContent;
const descriptionOf = (option: HTMLElement) =>
  option.querySelector('[data-slot="combobox-item-description"]')?.textContent;

const button = (text: string) =>
  [...document.querySelectorAll<HTMLElement>("button")].find(
    (element) => element.textContent === text,
  )!;

async function type(input: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await settle();
}

function Single({ onChange }: { onChange?: (value: string) => void }) {
  const [value, setValue] = useState<string | null>(null);
  return (
    <Combobox
      options={DATASETS}
      value={value}
      onValueChange={(next) => {
        setValue(next);
        onChange?.(next);
      }}
      placeholder="Choose a dataset"
      searchLabel="Search datasets"
      emptyLabel="No dataset matches."
      aria-label="Dataset"
      data-testid="dataset"
      required
    />
  );
}

const COLUMNS = Array.from({ length: 500 }, (_, index) => ({
  value: `c${index}`,
  label: `Column ${index}`,
}));

function Many() {
  const [value, setValue] = useState<string[]>(["c1", "c2"]);
  return (
    <>
      <Combobox
        multiple
        options={COLUMNS}
        value={value}
        onValueChange={setValue}
        summary={`${value.length} of 500 columns`}
        selectShownLabel="Select all shown"
        clearShownLabel="Clear shown"
        searchLabel="Search columns"
        emptyLabel="No column matches."
        aria-label="Key columns"
      />
      <output>{value.join(",")}</output>
    </>
  );
}

describe("Combobox", () => {
  it("is a 44 px combobox trigger with the placeholder, attributes on it", async () => {
    await mount(<Single />);
    const button = trigger();
    expect(button.getAttribute("role")).toBe("combobox");
    expect(button.className).toMatch(/\bh-11\b/);
    expect(button.textContent).toBe("Choose a dataset");
    expect(button.getAttribute("data-testid")).toBe("dataset");
    expect(button.getAttribute("aria-label")).toBe("Dataset");
    expect(button.getAttribute("aria-required")).toBe("true");
  });

  it("required: a form cannot be sent without a value, as with a Select", async () => {
    await mount(
      <form>
        <Single />
      </form>,
    );
    const form = document.querySelector("form")!;
    expect(trigger().getAttribute("aria-required")).toBe("true");
    expect(form.checkValidity()).toBe(false);
    await click(trigger());
    await click(options()[2]!);
    expect(trigger().textContent).toBe("Größe");
    expect(form.checkValidity()).toBe(true);
  });

  it("takes value or defaultValue, never both (by type)", () => {
    const both = (
      // @ts-expect-error: controlled and uncontrolled at once
      <Combobox
        options={DATASETS}
        value="a"
        defaultValue="b"
        onValueChange={() => {}}
        searchLabel="Search"
        emptyLabel="None"
      />
    );
    const unheard = (
      // @ts-expect-error: a controlled value needs onValueChange
      <Combobox
        options={DATASETS}
        value="a"
        searchLabel="Search"
        emptyLabel="None"
      />
    );
    expect([both, unheard]).toHaveLength(2);
  });

  it("opens with a search field; each option has its second line", async () => {
    await mount(<Single />);
    await click(trigger());
    // Named by both lines, as they show.
    expect(options()[0]!.textContent).toBe("Visitors by country Website");
    expect(search()).not.toBeNull();
    expect(search()!.getAttribute("aria-label")).toBe("Search datasets");
    expect(options().map(nameOf)).toEqual([
      "Visitors by country",
      "Visitors by country",
      "Größe",
    ]);
    expect(options().map(descriptionOf)).toEqual([
      "Website",
      "Shop analytics",
      "Manual",
    ]);
  });

  it("options are 44 px touch targets on phones", async () => {
    await mount(<Single />);
    await click(trigger());
    for (const option of options())
      expect(option.className.split(/\s+/)).toContain("max-phone:min-h-11");
  });

  it("filters by label and description, ignoring case and accents", async () => {
    await mount(<Single />);
    await click(trigger());
    await type(search()!, "visitors shop");
    expect(options().map(descriptionOf)).toEqual(["Shop analytics"]);
    await type(search()!, "grosse");
    expect(options().map(nameOf)).toEqual(["Größe"]);
    await type(search()!, "nothing like it");
    expect(options()).toHaveLength(0);
    expect(document.body.textContent).toContain("No dataset matches.");
  });

  it("chooses an option, closes and shows its label", async () => {
    const chosen: string[] = [];
    await mount(<Single onChange={(value) => chosen.push(value)} />);
    await click(trigger());
    await type(search()!, "shop");
    await click(options()[0]!);
    expect(chosen).toEqual(["b"]);
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    expect(trigger().textContent).toBe("Visitors by country");
  });

  it("closes on Escape and forgets the search", async () => {
    await mount(<Single />);
    await click(trigger());
    await type(search()!, "shop");
    await press("Escape", {}, search());
    await settle(50);
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    await click(trigger());
    expect(search()!.value).toBe("");
    expect(options()).toHaveLength(3);
  });

  it("multiple: 500 options open, filter, tick and stay open", async () => {
    await mount(<Many />);
    expect(trigger().textContent).toBe("2 of 500 columns");
    await click(trigger());
    expect(options()).toHaveLength(500);
    await type(search()!, "column 49");
    // 49, 149, 249, 349, 449 and 490–499.
    expect(options()).toHaveLength(15);
    await click(options()[0]!);
    expect(document.querySelector("output")!.textContent).toBe("c1,c2,c49");
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
  });

  it("multiple: ticks or unticks every option the search shows", async () => {
    await mount(<Many />);
    await click(trigger());
    await type(search()!, "column 49");
    await click(button("Select all shown"));
    expect(trigger().textContent).toBe("17 of 500 columns");
    await type(search()!, "");
    await click(button("Clear shown"));
    expect(trigger().textContent).toBe("0 of 500 columns");
  });

  it("by keyboard: ArrowDown opens with the focus in the search, arrows and Enter choose, Escape returns", async () => {
    const chosen: string[] = [];
    await mount(<Single onChange={(value) => chosen.push(value)} />);
    trigger().focus();
    // jsdom does not turn Enter on a button into a click; ArrowDown opens
    // it as well (a browser's Enter is the click, which other tests cover).
    await press("ArrowDown", {}, trigger());
    await settle(50);
    expect(document.activeElement).toBe(search());
    await type(search()!, "visitors");
    await press("ArrowDown", {}, search());
    await press("ArrowDown", {}, search());
    await press("Enter", {}, search());
    await settle(50);
    expect(chosen).toEqual(["b"]);
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(trigger());
    await press("ArrowDown", {}, trigger());
    await settle(50);
    await press("Escape", {}, search());
    await settle(50);
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(trigger());
  });

  it("multiple by keyboard: Enter ticks and unticks, the popup stays open", async () => {
    await mount(<Many />);
    trigger().focus();
    await press("ArrowDown", {}, trigger());
    await settle(50);
    await type(search()!, "column 7");
    // Column 7, 70–79, 107, 170–179 …: the first shown is Column 7.
    await press("ArrowDown", {}, search());
    await press("Enter", {}, search());
    expect(document.querySelector("output")!.textContent).toBe("c1,c2,c7");
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    await press("Enter", {}, search());
    expect(document.querySelector("output")!.textContent).toBe("c1,c2");
  });

  it("uncontrolled: starts from defaultValue and submits it by name", async () => {
    await mount(
      <form>
        <Combobox
          options={DATASETS}
          defaultValue="c"
          name="dataset"
          searchLabel="Search datasets"
          emptyLabel="None."
          aria-label="Dataset"
        />
      </form>,
    );
    expect(trigger().textContent).toBe("Größe");
    const form = document.querySelector("form")!;
    expect(new FormData(form).get("dataset")).toBe("c");
    await click(trigger());
    await click(options()[0]!);
    expect(trigger().textContent).toBe("Visitors by country");
    expect(new FormData(form).get("dataset")).toBe("a");
  });

  it("read-only: legible, marked, does not open", async () => {
    await mount(
      <Combobox
        options={DATASETS}
        value="c"
        onValueChange={() => {}}
        readOnly
        searchLabel="Search datasets"
        emptyLabel="None."
        aria-label="Dataset"
      />,
    );
    expect(trigger().textContent).toBe("Größe");
    expect(trigger().getAttribute("aria-readonly")).toBe("true");
    await click(trigger());
    expect(search()).toBeNull();
  });

  it("a value that is not among the options is said, not hidden", async () => {
    await mount(
      <Combobox
        options={DATASETS}
        value="deleted"
        onValueChange={() => {}}
        placeholder="Choose a dataset"
        unavailableLabel="Not available any more"
        searchLabel="Search datasets"
        emptyLabel="None."
        aria-label="Dataset"
      />,
    );
    expect(trigger().textContent).toBe("Not available any more");
    expect(trigger().hasAttribute("data-unavailable")).toBe(true);
  });

  it("multiple: values not among the options stay chosen through Clear shown", async () => {
    function Stale() {
      const [value, setValue] = useState<string[]>(["gone", "c1"]);
      return (
        <>
          <Combobox
            multiple
            options={COLUMNS.slice(0, 20)}
            value={value}
            onValueChange={setValue}
            summary={`${value.length} chosen`}
            selectShownLabel="Select all shown"
            clearShownLabel="Clear shown"
            searchLabel="Search columns"
            emptyLabel="None."
            aria-label="Key columns"
          />
          <output>{value.join(",")}</output>
        </>
      );
    }
    await mount(<Stale />);
    await click(trigger());
    await click(button("Clear shown"));
    expect(document.querySelector("output")!.textContent).toBe("gone");
  });

  it("in a Field: the trigger carries the error (aria-invalid, described)", async () => {
    await mount(
      <Field label="Dataset" error="Choose a dataset.">
        <Combobox
          options={DATASETS}
          value={null}
          onValueChange={() => {}}
          searchLabel="Search datasets"
          emptyLabel="None."
        />
      </Field>,
    );
    expect(trigger().getAttribute("aria-invalid")).toBe("true");
    const described = trigger().getAttribute("aria-describedby")!;
    expect(document.getElementById(described)?.textContent).toContain(
      "Choose a dataset.",
    );
    expect(
      document.querySelector(`label[for="${trigger().id}"]`)?.textContent,
    ).toBe("Dataset");
  });
});
