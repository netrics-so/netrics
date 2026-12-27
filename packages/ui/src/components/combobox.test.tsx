// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { cleanup, click, mount, press, settle } from "../test/dom";

import { Combobox, type ComboboxOption, type ComboboxProps } from "./combobox";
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

  it("multiple: Select all shown and Clear shown leave a disabled option as it is", async () => {
    function Locked() {
      const [value, setValue] = useState<string[]>(["c3"]);
      return (
        <>
          <Combobox
            multiple
            // c2 is taken elsewhere, c3 chosen and locked: neither changes.
            options={COLUMNS.slice(0, 4).map((option) =>
              option.value === "c2" || option.value === "c3"
                ? { ...option, disabled: true }
                : option,
            )}
            value={value}
            onValueChange={setValue}
            summary={(chosen) => `${chosen.length} of 4 columns`}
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
    await mount(<Locked />);
    await click(trigger());
    await click(button("Select all shown"));
    expect(document.querySelector("output")!.textContent).toBe("c0,c1,c3");
    await click(button("Clear shown"));
    expect(document.querySelector("output")!.textContent).toBe("c3");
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

  describe("a caller's search (search, loading, more, createOption)", () => {
    /** 5,000 values "on the server"; the caller shows a page of them. */
    const ALL = Array.from({ length: 5000 }, (_, index) => ({
      value: `v${index}`,
      label: `Value ${index}`,
    }));

    function Remote({
      initial = [] as string[],
      loading = false,
      more = true,
      onLoad = () => {},
      onSearch = (_text: string) => {},
      statusLabel,
      loadError,
    }: {
      initial?: string[];
      loading?: boolean;
      more?: boolean;
      onLoad?: () => void;
      onSearch?: (text: string) => void;
      statusLabel?: string;
      loadError?: ComboboxProps["loadError"];
    }) {
      const [search, setSearch] = useState("");
      const [value, setValue] = useState<string[]>(initial);
      // The caller's search: here a prefix of the label, so "Value 1"
      // would keep the 1,111 values that start with it.
      const options = ALL.filter((option) =>
        option.label.startsWith(search),
      ).slice(0, 3);
      return (
        <>
          <Combobox
            multiple
            options={options}
            value={value}
            onValueChange={setValue}
            summary={`${value.length} chosen`}
            selectShownLabel="Select all shown"
            clearShownLabel="Clear shown"
            searchLabel="Search values"
            emptyLabel="No values match."
            aria-label="Values"
            search={{
              value: search,
              onValueChange: (text) => {
                setSearch(text);
                onSearch(text);
              },
            }}
            loading={loading}
            loadingLabel="Loading values…"
            statusLabel={statusLabel}
            more={more ? { label: "Show 100 more", onLoad } : undefined}
            loadError={loadError}
            createOption={(text) =>
              text.trim() ? { value: text, label: text } : null
            }
            createLabel={(label) => `Use “${label}”`}
          />
          <output>{value.join(",")}</output>
        </>
      );
    }

    const chosenText = () => document.querySelector("output")!.textContent;
    const status = () =>
      document.querySelector<HTMLElement>('[data-slot="combobox-status"]')!;
    // Base UI marks a live region's first text with a word joiner (U+2060)
    // for 200 ms, so VoiceOver notices it.
    const said = () => status().textContent!.replace(/\u2060/g, "");
    const list = () => document.querySelector<HTMLElement>('[role="listbox"]');

    it("with search the options are not filtered by the component and typing calls onValueChange", async () => {
      const typed: string[] = [];
      function Unfiltered() {
        const [search, setSearch] = useState("");
        return (
          <Combobox
            options={DATASETS}
            value={null}
            onValueChange={() => {}}
            searchLabel="Search datasets"
            emptyLabel="None."
            aria-label="Dataset"
            search={{
              value: search,
              onValueChange: (text) => {
                typed.push(text);
                setSearch(text);
              },
            }}
          />
        );
      }
      await mount(<Unfiltered />);
      await click(trigger());
      await type(search()!, "nothing like it");
      expect(typed).toContain("nothing like it");
      expect(search()!.value).toBe("nothing like it");
      // Shown as given: the caller searches (on the server).
      expect(options().map(nameOf)).toEqual([
        "Visitors by country",
        "Visitors by country",
        "Größe",
      ]);
    });

    it("loading shows the status row with loadingLabel", async () => {
      await mount(<Remote loading statusLabel="3 of 5,000 values" />);
      await click(trigger());
      expect(status().getAttribute("role")).toBe("status");
      expect(status().getAttribute("aria-live")).toBe("polite");
      expect(said()).toBe("Loading values…");
      // The status row is the signal; the old rows are not options.
      expect(options()).toHaveLength(0);
    });

    it("the status says the caller's count once loaded, and nothing found is said only when not loading", async () => {
      const { rerender } = await mount(
        <Remote statusLabel="3 of 5,000 values" />,
      );
      await click(trigger());
      expect(said()).toBe("3 of 5,000 values");
      expect(list()!.hasAttribute("aria-busy")).toBe(false);
      await type(search()!, "Nope");
      // Only the typed value is offered; nothing found is said.
      expect(options().map(nameOf)).toEqual(["Use “Nope”"]);
      expect(document.body.textContent).not.toContain("No values match.");
      await rerender(<Remote loading statusLabel="3 of 5,000 values" />);
      expect(document.body.textContent).not.toContain("No values match.");
    });

    it("more renders a button after the options and Enter on it calls onLoad without closing", async () => {
      let loads = 0;
      await mount(<Remote onLoad={() => (loads += 1)} />);
      await click(trigger());
      const more = button("Show 100 more");
      expect(more.getAttribute("type")).toBe("button");
      // After the options, outside the listbox (an action, not a result).
      expect(list()!.contains(more)).toBe(false);
      expect(
        options()[2]!.compareDocumentPosition(more) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      more.focus();
      await press("Enter", {}, more);
      expect(loads).toBe(1);
      expect(trigger().getAttribute("aria-expanded")).toBe("true");
      await click(more);
      expect(loads).toBe(2);
      expect(trigger().getAttribute("aria-expanded")).toBe("true");
    });

    it("more while loading keeps the focus and calls nothing", async () => {
      let loads = 0;
      function Busy() {
        return (
          <Combobox
            options={DATASETS}
            value={null}
            onValueChange={() => {}}
            searchLabel="Search datasets"
            emptyLabel="None."
            aria-label="Dataset"
            search={{ value: "", onValueChange: () => {} }}
            more={{
              label: "Show 100 more",
              onLoad: () => (loads += 1),
              loading: true,
            }}
          />
        );
      }
      await mount(<Busy />);
      await click(trigger());
      const more = button("Show 100 more");
      more.focus();
      expect(more.hasAttribute("disabled")).toBe(false);
      expect(more.getAttribute("aria-disabled")).toBe("true");
      expect(more.getAttribute("aria-busy")).toBe("true");
      await press("Enter", {}, more);
      await click(more);
      expect(loads).toBe(0);
      expect(document.activeElement).toBe(more);
    });

    it("when more goes away under the focus, the focus goes back to the search", async () => {
      const { rerender } = await mount(<Remote />);
      await click(trigger());
      button("Show 100 more").focus();
      await rerender(<Remote more={false} />);
      expect(document.activeElement).toBe(search());
    });

    it("createOption's option is offered last and not when an option has that value", async () => {
      await mount(<Remote />);
      await click(trigger());
      await type(search()!, "Value 4");
      expect(options().map(nameOf)).toEqual([
        "Value 4",
        "Value 40",
        "Value 41",
        "Use “Value 4”",
      ]);
      // A caller whose options hold the typed value: not offered twice.
      function Holding() {
        const [search, setSearch] = useState("");
        return (
          <Combobox
            options={[{ value: "v4", label: "Value 4" }]}
            value={null}
            onValueChange={() => {}}
            searchLabel="Search values"
            emptyLabel="None."
            aria-label="Value"
            search={{ value: search, onValueChange: setSearch }}
            createOption={(text) =>
              text ? { value: "v4", label: text } : null
            }
            createLabel={(label) => `Use “${label}”`}
          />
        );
      }
      await cleanup();
      await mount(<Holding />);
      await click(trigger());
      await type(search()!, "Value 4");
      expect(options().map(nameOf)).toEqual(["Value 4"]);
    });

    it("a created option is taken by keyboard and stays chosen", async () => {
      await mount(<Remote />);
      trigger().focus();
      await press("ArrowDown", {}, trigger());
      await settle(50);
      await type(search()!, "Zed");
      await press("ArrowDown", {}, search());
      await press("Enter", {}, search());
      expect(chosenText()).toBe("Zed");
      // The search stays (Base UI would clear it after a tick): the
      // caller keeps its pages.
      expect(search()!.value).toBe("Zed");
      expect(trigger().getAttribute("aria-expanded")).toBe("true");
    });

    it("a chosen value missing from the current options stays chosen in multiple", async () => {
      await mount(<Remote initial={["v4999"]} />);
      await click(trigger());
      await type(search()!, "Value 2");
      await click(options()[0]!);
      expect(chosenText()).toBe("v4999,v2");
      await click(button("Clear shown"));
      expect(chosenText()).toBe("v4999");
    });

    it("single: the label of a value chosen from an earlier page stays on the trigger", async () => {
      function Paged() {
        const [search, setSearch] = useState("");
        const [value, setValue] = useState<string | null>(null);
        const options = ALL.filter((option) =>
          option.label.startsWith(search),
        ).slice(0, 3);
        return (
          <Combobox
            options={options}
            value={value}
            onValueChange={setValue}
            unavailableLabel="Not available"
            searchLabel="Search values"
            emptyLabel="None."
            aria-label="Value"
            search={{ value: search, onValueChange: setSearch }}
          />
        );
      }
      await mount(<Paged />);
      await click(trigger());
      await type(search()!, "Value 42");
      await click(options()[1]!);
      // Closed, the search is forgotten and the page no longer lists it.
      expect(trigger().getAttribute("aria-expanded")).toBe("false");
      expect(trigger().textContent).toBe("Value 420");
    });

    it("a failed read says so with a retry, instead of nothing found", async () => {
      let retries = 0;
      await mount(
        <Remote
          more={false}
          loadError={{
            label: "The values could not be loaded.",
            retryLabel: "Try again",
            onRetry: () => (retries += 1),
          }}
        />,
      );
      await click(trigger());
      expect(said()).toBe("The values could not be loaded.");
      await click(button("Try again"));
      expect(retries).toBe(1);
      expect(trigger().getAttribute("aria-expanded")).toBe("true");
    });

    it("by type: loading needs loadingLabel", () => {
      const unnamed = (
        // @ts-expect-error: loading without the words for it
        <Combobox
          options={DATASETS}
          value={null}
          onValueChange={() => {}}
          searchLabel="Search"
          emptyLabel="None"
          loading
        />
      );
      expect(unnamed).toBeTruthy();
    });

    it("without search nothing changes: no status row, no more", async () => {
      await mount(<Single />);
      await click(trigger());
      expect(document.querySelector('[data-slot="combobox-more"]')).toBeNull();
      await type(search()!, "shop");
      expect(options().map(descriptionOf)).toEqual(["Shop analytics"]);
    });

    /**
     * A caller whose options and loading the test sets directly: a search
     * that is still being read keeps its old rows (as useFilterValues
     * does), then its answer replaces them.
     */
    let setList: (options: ComboboxOption[]) => void = () => {};
    let setBusy: (loading: boolean) => void = () => {};
    let setPaging: (loading: boolean) => void = () => {};
    function Driven({ many = false }: { many?: boolean }) {
      const [options, setOptions] = useState<ComboboxOption[]>(ALL.slice(0, 5));
      const [loading, setLoading] = useState(false);
      const [paging, setPagingState] = useState(false);
      const [search, setSearch] = useState("");
      const [one, setOne] = useState<string | null>(null);
      const [several, setSeveral] = useState<string[]>([]);
      setList = setOptions;
      setBusy = setLoading;
      setPaging = setPagingState;
      const shared = {
        options,
        searchLabel: "Search values",
        emptyLabel: "None.",
        "aria-label": "Values",
        search: { value: search, onValueChange: setSearch },
        loading,
        loadingLabel: "Loading values…",
        more: { label: "Show 100 more", onLoad: () => {}, loading: paging },
      };
      return (
        <>
          {many ? (
            <Combobox
              {...shared}
              multiple
              value={several}
              onValueChange={setSeveral}
              summary={`${several.length} chosen`}
              selectShownLabel="Select all shown"
              clearShownLabel="Clear shown"
            />
          ) : (
            <Combobox {...shared} value={one} onValueChange={setOne} />
          )}
          <output>{many ? several.join(",") : (one ?? "")}</output>
        </>
      );
    }
    const highlighted = () =>
      options().filter((option) => option.hasAttribute("data-highlighted"));

    it("a search being read leaves its old rows inert: arrow to row 3, other rows arrive, Enter chooses nothing", async () => {
      await mount(<Driven />);
      trigger().focus();
      await press("ArrowDown", {}, trigger());
      await settle(50);
      await press("ArrowDown", {}, search());
      await press("ArrowDown", {}, search());
      await press("ArrowDown", {}, search());
      expect(highlighted().map(nameOf)).toEqual(["Value 2"]);
      // A new search: still being read, the old rows stay in sight.
      await type(search()!, "Val");
      await act(async () => setBusy(true));
      await settle();
      expect(document.body.textContent).toContain("Value 2");
      // Shown, not offered: no option, nothing highlighted.
      expect(options()).toHaveLength(0);
      await press("ArrowDown", {}, search());
      await press("Enter", {}, search());
      expect(chosenText()).toBe("");
      // Enter while it reads does nothing, not even close.
      expect(trigger().getAttribute("aria-expanded")).toBe("true");
      // The answer, other rows: nothing is highlighted, so Enter takes
      // nothing the user did not hear.
      await act(async () => {
        setList(ALL.slice(100, 105));
        setBusy(false);
      });
      await settle();
      expect(options().map(nameOf)[0]).toBe("Value 100");
      expect(highlighted()).toHaveLength(0);
      await press("Enter", {}, search());
      expect(chosenText()).toBe("");
    });

    it("Select all shown while a search is read ticks nothing", async () => {
      await mount(<Driven many />);
      await click(trigger());
      await act(async () => setBusy(true));
      await settle();
      const all = button("Select all shown");
      expect(all.getAttribute("aria-disabled")).toBe("true");
      await click(all);
      await click(button("Clear shown"));
      expect(chosenText()).toBe("");
      await act(async () => setBusy(false));
      await settle();
      await click(button("Select all shown"));
      expect(chosenText()).toBe("v0,v1,v2,v3,v4");
    });

    it("a page of more keeps the highlight on the same value", async () => {
      await mount(<Driven />);
      trigger().focus();
      await press("ArrowDown", {}, trigger());
      await settle(50);
      await press("ArrowDown", {}, search());
      await press("ArrowDown", {}, search());
      expect(highlighted().map(nameOf)).toEqual(["Value 1"]);
      await act(async () => setPaging(true));
      await settle();
      // While a page loads, the rows stay options (it only appends).
      expect(options()).toHaveLength(5);
      await act(async () => {
        setList(ALL.slice(0, 10));
        setPaging(false);
      });
      await settle();
      expect(options()).toHaveLength(10);
      expect(highlighted().map(nameOf)).toEqual(["Value 1"]);
      await press("Enter", {}, search());
      expect(chosenText()).toBe("v1");
    });

    it("the status row says Loading while a page of more loads", async () => {
      await mount(<Driven />);
      await click(trigger());
      await act(async () => setPaging(true));
      await settle();
      expect(said()).toBe("Loading values…");
      // A page appends: the listbox is not busy, its rows still count.
      expect(list()!.hasAttribute("aria-busy")).toBe(false);
    });

    it("labelOf names a chosen single value the options do not hold; null says it is gone", async () => {
      const known: Record<string, string | null> = {
        '"de"': "Germany",
        '"gone"': null,
      };
      const { rerender } = await mount(
        <Combobox
          options={ALL.slice(0, 3)}
          value={'"de"'}
          onValueChange={() => {}}
          labelOf={(value) => known[value] ?? null}
          unavailableLabel="Not available any more"
          searchLabel="Search values"
          emptyLabel="None."
          aria-label="Country"
          search={{ value: "", onValueChange: () => {} }}
        />,
      );
      expect(trigger().textContent).toBe("Germany");
      expect(trigger().hasAttribute("data-unavailable")).toBe(false);
      await rerender(
        <Combobox
          options={ALL.slice(0, 3)}
          value={'"gone"'}
          onValueChange={() => {}}
          labelOf={(value) => known[value] ?? null}
          unavailableLabel="Not available any more"
          searchLabel="Search values"
          emptyLabel="None."
          aria-label="Country"
          search={{ value: "", onValueChange: () => {} }}
        />,
      );
      expect(trigger().textContent).toBe("Not available any more");
      expect(trigger().hasAttribute("data-unavailable")).toBe(true);
    });

    it("a typed value not in the data reads its own text, not unavailable", async () => {
      await mount(
        <Combobox
          options={ALL.slice(0, 3)}
          value={'"Neu"'}
          onValueChange={() => {}}
          labelOf={() => "Neu"}
          unavailableLabel="Not available any more"
          searchLabel="Search values"
          emptyLabel="None."
          aria-label="Value"
          search={{ value: "", onValueChange: () => {} }}
          createOption={(text) => (text ? { value: text, label: text } : null)}
          createLabel={(label) => `Use “${label}”`}
        />,
      );
      expect(trigger().hasAttribute("data-unavailable")).toBe(false);
      expect(trigger().textContent).toBe("Neu");
    });

    it("takes the props of a caller's search only with `search` (a type error without it), a failed read either way", () => {
      const base = {
        options: [],
        searchLabel: "Search values",
        emptyLabel: "None.",
      };
      const searched: ComboboxProps[] = [
        {
          ...base,
          search: { value: "", onValueChange: () => {} },
          statusLabel: "100 of 5,000 values",
          more: { label: "Show 100 more", onLoad: () => {} },
          loadError: { label: "Could not load." },
          loading: false,
          loadingLabel: "Loading…",
          createOption: () => null,
          createLabel: (label) => `Use “${label}”`,
        },
      ];
      const unsearched: ComboboxProps[] = [
        // @ts-expect-error statusLabel needs `search`.
        { ...base, statusLabel: "100 of 5,000 values" },
        // @ts-expect-error more needs `search`.
        { ...base, more: { label: "Show 100 more", onLoad: () => {} } },
        // @ts-expect-error loading needs `search`.
        { ...base, loading: true, loadingLabel: "Loading…" },
        // @ts-expect-error createOption needs `search`.
        { ...base, createOption: () => null, createLabel: (l) => l },
      ];
      // A failed read is said with or without a search.
      const failed: ComboboxProps = {
        ...base,
        loadError: { label: "Could not load." },
      };
      expect(searched).toHaveLength(1);
      expect(unsearched).toHaveLength(4);
      expect(failed.loadError?.label).toBe("Could not load.");
    });

    it("takes no valueDescription: no page passed one, a value's state is said by its caller", () => {
      const props: ComboboxProps = {
        options: [],
        searchLabel: "Search values",
        emptyLabel: "None.",
        // @ts-expect-error valueDescription is not a Combobox prop.
        valueDescription: () => null,
      };
      expect(props.options).toEqual([]);
    });

    it("multiple: the summary reads chosen values through the caller's labelOf", async () => {
      const names: Record<string, string> = {
        '"de"': "Germany",
        '"fr"': "France",
      };
      await mount(
        <Combobox
          multiple
          options={ALL.slice(0, 3)}
          value={['"de"', '"fr"']}
          onValueChange={() => {}}
          labelOf={(value) => names[value] ?? null}
          summary={(chosen) => chosen.map((value) => names[value]).join(", ")}
          selectShownLabel="Select all shown"
          clearShownLabel="Clear shown"
          searchLabel="Search values"
          emptyLabel="None."
          aria-label="Countries"
          search={{ value: "", onValueChange: () => {} }}
        />,
      );
      expect(trigger().textContent).toBe("Germany, France");
    });

    it("createLabel words the row as an action; once chosen the value reads its own label (single)", async () => {
      function Typed() {
        const [search, setSearch] = useState("");
        const [value, setValue] = useState<string | null>(null);
        return (
          <Combobox
            options={[]}
            value={value}
            onValueChange={setValue}
            searchLabel="Search values"
            emptyLabel="None."
            aria-label="Value"
            search={{ value: search, onValueChange: setSearch }}
            createOption={(text) =>
              text ? { value: `"${text}"`, label: text } : null
            }
            createLabel={(label) => `Use “${label}”`}
          />
        );
      }
      await mount(<Typed />);
      await click(trigger());
      await type(search()!, "4711");
      // The row is named as the action it is.
      expect(nameOf(options()[0]!)).toBe("Use “4711”");
      await click(options()[0]!);
      expect(trigger().getAttribute("aria-expanded")).toBe("false");
      expect(trigger().textContent).toBe("4711");
    });

    it("multiple: a created value is ticked as itself, its row stays worded as the action", async () => {
      await mount(<Remote />);
      await click(trigger());
      await type(search()!, "Zed");
      const row = options().at(-1)!;
      expect(nameOf(row)).toBe("Use “Zed”");
      await click(row);
      expect(chosenText()).toBe("Zed");
      expect(options().at(-1)!.getAttribute("aria-selected")).toBe("true");
    });

    it("a failure without a retry offers none, and a typed value can still be taken", async () => {
      await mount(
        <Remote
          more={false}
          loadError={{ label: "Your role cannot load these values." }}
        />,
      );
      await click(trigger());
      expect(said()).toBe("Your role cannot load these values.");
      expect(document.querySelector('[data-slot="combobox-more"]')).toBeNull();
      await type(search()!, "Zed");
      await click(options().at(-1)!);
      expect(chosenText()).toBe("Zed");
    });
  });

  it("without search: a picked value the options then drop reads unavailableLabel (stage 2)", async () => {
    function Dropping() {
      const [value, setValue] = useState<string | null>(null);
      const [options, setOptions] = useState(DATASETS);
      return (
        <>
          <Combobox
            options={options}
            value={value}
            onValueChange={setValue}
            unavailableLabel="Not available any more"
            searchLabel="Search datasets"
            emptyLabel="None."
            aria-label="Dataset"
          />
          <button type="button" onClick={() => setOptions(DATASETS.slice(2))}>
            Change source
          </button>
        </>
      );
    }
    await mount(<Dropping />);
    await click(trigger());
    await click(options()[0]!);
    expect(trigger().textContent).toBe("Visitors by country");
    await click(button("Change source"));
    expect(trigger().textContent).toBe("Not available any more");
    expect(trigger().hasAttribute("data-unavailable")).toBe(true);
  });
});

describe("Combobox groups and leading marks", () => {
  const SOURCES: ComboboxOption[] = [
    {
      value: "m-sales",
      label: "Sales",
      group: "Models",
      leading: <span data-testid="mark-sales">SH</span>,
    },
    {
      value: "m-traffic",
      label: "Traffic",
      group: "Models",
      leading: <span>WA</span>,
    },
    {
      value: "t-orders",
      label: "Orders",
      description: "Prepared",
      group: "Tables",
      leading: <span>SH</span>,
    },
    { value: "t-targets", label: "Targets", group: "Tables" },
  ];

  function Sources() {
    const [value, setValue] = useState<string | null>("m-sales");
    return (
      <Combobox
        options={SOURCES}
        value={value}
        onValueChange={setValue}
        searchLabel="Search sources"
        emptyLabel="No source matches."
        aria-label="Source"
      />
    );
  }

  const groupsShown = () =>
    [...document.querySelectorAll<HTMLElement>('[role="group"]')].map(
      (group) => [
        document.getElementById(group.getAttribute("aria-labelledby")!)
          ?.textContent,
        [...group.querySelectorAll<HTMLElement>('[role="option"]')].map(
          (option) => nameOf(option),
        ),
      ],
    );

  it("groups: consecutive options of one group under its label, filtered with them", async () => {
    await mount(<Sources />);
    await click(trigger());
    expect(groupsShown()).toEqual([
      ["Models", ["Sales", "Traffic"]],
      ["Tables", ["Orders", "Targets"]],
    ]);
    // A search keeps each match under its group and drops empty groups.
    await type(search()!, "or");
    expect(groupsShown()).toEqual([["Tables", ["Orders"]]]);
    await type(search()!, "");
    // The keyboard walks the options across groups, never onto a label.
    search()!.focus();
    await press("ArrowDown");
    await press("ArrowDown");
    await press("ArrowDown");
    await press("Enter");
    expect(trigger().textContent).toContain("Orders");
  });

  it("leading is aria-hidden, on the option and on the trigger", async () => {
    await mount(<Sources />);
    // The chosen option's mark on the trigger, out of its name.
    const onTrigger = trigger().querySelector(
      '[data-slot="combobox-item-leading"]',
    )!;
    expect(onTrigger.getAttribute("aria-hidden")).toBe("true");
    expect(onTrigger.textContent).toBe("SH");
    await click(trigger());
    const sales = options().find((option) => nameOf(option) === "Sales")!;
    const mark = sales.querySelector('[data-slot="combobox-item-leading"]')!;
    expect(mark.getAttribute("aria-hidden")).toBe("true");
    expect(mark.querySelector('[data-testid="mark-sales"]')).not.toBeNull();
    // An option without a mark keeps the column, so labels line up.
    const targets = options().find((option) => nameOf(option) === "Targets")!;
    expect(
      targets.querySelector('[data-slot="combobox-item-leading"]'),
    ).not.toBeNull();
  });

  it("without groups or marks nothing is added", async () => {
    await mount(<Single />);
    await click(trigger());
    expect(document.querySelector('[role="group"]')).toBeNull();
    expect(
      document.querySelector('[data-slot="combobox-item-leading"]'),
    ).toBeNull();
  });

  it("a new mark for the same option replaces the old one", async () => {
    const view = await mount(
      <Combobox
        options={[{ value: "a", label: "Sales", leading: <span>OLD</span> }]}
        value="a"
        onValueChange={() => {}}
        searchLabel="Search"
        emptyLabel="None"
        aria-label="Source"
      />,
    );
    await view.rerender(
      <Combobox
        options={[{ value: "a", label: "Sales", leading: <span>NEW</span> }]}
        value="a"
        onValueChange={() => {}}
        searchLabel="Search"
        emptyLabel="None"
        aria-label="Source"
      />,
    );
    expect(
      trigger().querySelector('[data-slot="combobox-item-leading"]')
        ?.textContent,
    ).toBe("NEW");
  });

  it("the old rows shown while a search is read keep their group labels", async () => {
    await mount(
      <Combobox
        options={SOURCES}
        value={null}
        onValueChange={() => {}}
        search={{ value: "a", onValueChange: () => {} }}
        loading
        loadingLabel="Searching…"
        searchLabel="Search sources"
        emptyLabel="No source matches."
        aria-label="Source"
      />,
    );
    await click(trigger());
    const stale = document.querySelector('[data-slot="combobox-stale"]')!;
    expect(stale.textContent).toContain("Models");
    expect(stale.textContent).toContain("Tables");
  });

  it("without search: a failed read says so in the popup with its retry, keeps what it still offers, and describes the trigger", async () => {
    let retried = 0;
    await mount(
      <Combobox
        options={DATASETS.slice(0, 1)}
        value="gone"
        onValueChange={() => {}}
        unavailableLabel="Not loaded"
        searchLabel="Search datasets"
        emptyLabel="No dataset matches."
        aria-label="Dataset"
        loadError={{
          label: "Datasets could not be loaded.",
          retryLabel: "Try again: datasets",
          onRetry: () => (retried += 1),
        }}
      />,
    );
    // Closed: the mark, and what failed in the trigger's description.
    expect(
      trigger().querySelector('[data-slot="combobox-load-error-mark"]'),
    ).not.toBeNull();
    const described = (trigger().getAttribute("aria-describedby") ?? "")
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent);
    expect(described).toContain("Datasets could not be loaded.");
    await click(trigger());
    const status = document.querySelector<HTMLElement>(
      '[data-slot="combobox-status"]',
    )!;
    expect(status.textContent!.replace(/\u2060/g, "")).toBe(
      "Datasets could not be loaded.",
    );
    expect(options().map(nameOf)).toEqual(["Visitors by country"]);
    await click(button("Try again: datasets"));
    expect(retried).toBe(1);
  });

  it("without search and without a failure: no status row, no error mark", async () => {
    await mount(<Single />);
    expect(
      trigger().querySelector('[data-slot="combobox-load-error-mark"]'),
    ).toBeNull();
    await click(trigger());
    expect(document.querySelector('[data-slot="combobox-status"]')).toBeNull();
  });
});
