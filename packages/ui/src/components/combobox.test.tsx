// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { cleanup, click, mount, press, settle } from "../test/dom";

import { Combobox } from "./combobox";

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
    // Required marks the trigger; no hidden input asks the browser.
    expect(button.getAttribute("aria-required")).toBe("true");
    expect(document.querySelector("input[required]")).toBeNull();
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
    await click(
      document.querySelector<HTMLElement>(
        '[data-slot="combobox-select-shown"]',
      )!,
    );
    expect(trigger().textContent).toBe("17 of 500 columns");
    await type(search()!, "");
    await click(
      document.querySelector<HTMLElement>(
        '[data-slot="combobox-clear-shown"]',
      )!,
    );
    expect(trigger().textContent).toBe("0 of 500 columns");
  });
});
