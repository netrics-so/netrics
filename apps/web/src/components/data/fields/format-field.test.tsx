// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import type { FieldFormat } from "@netrics/domain";

import { mountI18n } from "@/lib/i18n/test-render";
import { choose, optionsOf, typeInto } from "@/test/interact";
import {
  accessibleDescription,
  byLabel,
  byRole,
  queryByRole,
} from "@/test/roles";

import {
  currencyDraft,
  currencyDraftInvalid,
  FormatField,
  formatChoice,
  reportInvalidFormat,
  syncCurrencyDraft,
  typeCurrencyDraft,
} from "./format-field";

let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
});

let latest: FieldFormat | null | undefined;
function Editor({
  initial,
  ...props
}: { initial: FieldFormat | null } & Partial<
  Parameters<typeof FormatField>[0]
>) {
  const [value, setValue] = useState<FieldFormat | null>(initial);
  latest = value;
  return (
    <FormatField
      {...props}
      value={value}
      onChange={(next) => {
        latest = next;
        setValue(next);
      }}
    />
  );
}

// Ported from format-editor.test.tsx: the currency box of a currency
// format (review of #1019) keeps a partial code while it is typed, and
// shows the format's code again when that changes from outside.
describe("the currency box of a format", () => {
  it("keeps a partial code while it is typed", () => {
    expect(currencyDraft(undefined)).toEqual({ text: "", given: undefined });
    let draft = typeCurrencyDraft("e");

    expect(draft).toEqual({ text: "E", given: undefined });
    // The format gets no code yet, so its code stays none: still "E".
    expect(syncCurrencyDraft(draft, undefined)).toBe(draft);
    draft = typeCurrencyDraft("eur");
    expect(draft).toEqual({ text: "EUR", given: "EUR" });
    expect(syncCurrencyDraft(draft, "EUR")).toBe(draft);
    // Deleting a letter leaves the format without a code, the box with "EU".
    draft = typeCurrencyDraft("EU");
    expect(syncCurrencyDraft(draft, undefined)).toEqual({
      text: "EU",
      given: undefined,
    });
  });

  it("shows the format's code again when it changes from outside", () => {
    const typed = typeCurrencyDraft("EUR");
    expect(syncCurrencyDraft(typed, "USD")).toEqual({
      text: "USD",
      given: "USD",
    });
    expect(syncCurrencyDraft(typed, undefined)).toEqual({
      text: "",
      given: undefined,
    });
    expect(syncCurrencyDraft(typeCurrencyDraft("E"), "JPY")).toEqual({
      text: "JPY",
      given: "JPY",
    });
  });

  it("calls a partial code invalid, an empty box or a whole code not (review of #1019)", async () => {
    expect(currencyDraftInvalid(typeCurrencyDraft("EU"))).toBe(true);
    expect(currencyDraftInvalid(typeCurrencyDraft(""))).toBe(false);
    expect(currencyDraftInvalid(typeCurrencyDraft("eur"))).toBe(false);
    mounted = await mountI18n(
      <FormatField value={{ kind: "currency" }} onChange={() => {}} />,
      "de",
    );
    expect(document.querySelector("[aria-invalid]")).toBeNull();
  });

  it("shows the code of the format it is given", async () => {
    mounted = await mountI18n(
      <FormatField
        value={{ kind: "currency", currency: "CHF" }}
        onChange={() => {}}
      />,
    );
    expect((byLabel("Currency") as HTMLInputElement).value).toBe("CHF");
    await mounted.unmount();
    mounted = await mountI18n(
      <FormatField value={{ kind: "currency" }} onChange={() => {}} />,
    );
    expect((byLabel("Currency") as HTMLInputElement).value).toBe("");
  });
});

describe("FormatField", () => {
  it("re-exports the legacy helpers", () => {
    expect(formatChoice({ kind: "percent", base: "ratio" })).toBe(
      "percentRatio",
    );
    expect(formatChoice(null)).toBe("");
  });

  it("offers none and every kind, with the caller's word for none", async () => {
    mounted = await mountI18n(
      <FormatField
        value={null}
        noneLabel="As its column shows it"
        onChange={() => {}}
      />,
    );
    expect(await optionsOf(byRole("combobox", "Format"))).toEqual([
      "As its column shows it",
      "Number",
      "Count",
      "Percent of a ratio (0.25 shows 25%)",
      "Percent in points (25 shows 25%)",
      "Amount of money",
      "Duration",
    ]);
  });

  it("keeps the decimals when the kind changes, and sets them", async () => {
    mounted = await mountI18n(
      <Editor initial={{ kind: "number", decimals: 2 }} label="Show as" />,
    );
    await choose(byRole("combobox", "Show as"), "Amount of money");
    expect(latest).toEqual({ kind: "currency", decimals: 2 });
    await choose(byRole("combobox", "Decimal places"), "Automatic");
    expect(latest).toEqual({ kind: "currency" });
    await choose(byRole("combobox", "Decimal places"), "3");
    expect(latest).toEqual({ kind: "currency", decimals: 3 });
    await choose(byRole("combobox", "Show as"), "Duration");
    expect(latest).toEqual({ kind: "duration", unit: "s" });
    expect(queryByRole("combobox", "Decimal places")).toBeNull();
    await choose(byRole("combobox", "Values are in"), "Minutes");
    expect(latest).toEqual({ kind: "duration", unit: "min" });
    await choose(byRole("combobox", "Show as"), "As its type shows it");
    expect(latest).toBeNull();
  });

  it("ties the description to the format list", async () => {
    mounted = await mountI18n(
      <FormatField
        value={null}
        description="Only how it is shown."
        onChange={() => {}}
      />,
    );
    expect(accessibleDescription(byRole("combobox", "Format"))).toBe(
      "Only how it is shown.",
    );
  });

  it("a partial code is an error tied to its box, and stops Done and Save", async () => {
    mounted = await mountI18n(<Editor initial={{ kind: "currency" }} />);
    const box = byLabel("Currency");
    await typeInto(box, "eu");
    expect((box as HTMLInputElement).value).toBe("EU");
    expect(latest).toEqual({ kind: "currency" });
    expect(box.getAttribute("aria-invalid")).toBe("true");
    expect(accessibleDescription(box)).toContain(
      "Enter a three-letter currency code",
    );
    // The legacy helper (Studio, editors) finds the new field's box.
    expect(reportInvalidFormat(document)).toBe(true);
    await typeInto(box, "eur");
    expect(latest).toEqual({ kind: "currency", currency: "EUR" });
    expect(box.getAttribute("aria-invalid")).toBeNull();
    expect(reportInvalidFormat(document)).toBe(false);
  });

  it('"EU" reports onTextChange with null and keeps the last value', async () => {
    const heard: [string, FieldFormat | null][] = [];
    mounted = await mountI18n(
      <Editor
        initial={{ kind: "currency", currency: "USD", decimals: 2 }}
        onTextChange={(text, value) => heard.push([text, value])}
      />,
    );
    const box = byLabel("Currency") as HTMLInputElement;
    await typeInto(box, "eu");
    // A partial code is no value: the page hears the text, the format
    // keeps its last code, and the box keeps what was typed.
    expect(heard).toEqual([["EU", null]]);
    expect(latest).toEqual({ kind: "currency", currency: "USD", decimals: 2 });
    expect(box.value).toBe("EU");
    expect(box.getAttribute("aria-invalid")).toBe("true");
    // The page holds it: the box does not stop a native form itself.
    expect(reportInvalidFormat(document)).toBe(false);
    await typeInto(box, "eur");
    const eur = { kind: "currency", currency: "EUR", decimals: 2 };
    expect(heard.at(-1)).toEqual(["EUR", eur]);
    expect(latest).toEqual(eur);
    // An empty box is a value: the code from the field's currency column.
    await typeInto(box, "");
    expect(heard.at(-1)).toEqual(["", { kind: "currency", decimals: 2 }]);
    expect(latest).toEqual({ kind: "currency", decimals: 2 });
  });

  it("with the text kept by the page, the box shows that text whenever it changes", async () => {
    const heard: [string, FieldFormat | null][] = [];
    let setText: (text: string | null) => void = () => {};
    function Page() {
      const [text, set] = useState<string | null>(null);
      setText = set;
      return (
        <FormatField
          value={{ kind: "currency", currency: "USD" }}
          text={text}
          onChange={() => {}}
          onTextChange={(next, value) => heard.push([next, value])}
        />
      );
    }
    mounted = await mountI18n(<Page />);
    const box = byLabel("Currency") as HTMLInputElement;
    // Nothing held: the format's code.
    expect(box.value).toBe("USD");
    // The page now holds a code for this box (moved here): shown, in the
    // same box, without opening it anew.
    await act(async () => setText("EU"));
    expect(box.value).toBe("EU");
    // Typing is heard; the box shows what the page keeps, not a copy.
    await typeInto(box, "g");
    expect(heard.at(-1)).toEqual(["G", null]);
    expect(box.value).toBe("EU");
    await act(async () => setText("G"));
    expect(box.value).toBe("G");
    // Released: the format's code again.
    await act(async () => setText(null));
    expect(box.value).toBe("USD");
  });

  it("is disabled as a whole", async () => {
    mounted = await mountI18n(
      <FormatField
        value={{ kind: "currency", decimals: 1 }}
        disabled
        onChange={() => {}}
      />,
    );
    for (const name of ["Format", "Decimal places"])
      expect(
        byRole("combobox", name).hasAttribute("disabled") ||
          byRole("combobox", name).getAttribute("aria-disabled") === "true" ||
          byRole("combobox", name).hasAttribute("data-disabled"),
      ).toBe(true);
    expect((byLabel("Currency") as HTMLInputElement).disabled).toBe(true);
  });

  it("speaks German", async () => {
    mounted = await mountI18n(
      <FormatField
        value={{ kind: "duration", unit: "h" }}
        onChange={() => {}}
      />,
      "de",
    );
    expect(byRole("combobox", "Format").textContent).toContain("Dauer");
    expect(byRole("combobox", "Werte sind in").textContent).toContain(
      "Stunden",
    );
  });
});
