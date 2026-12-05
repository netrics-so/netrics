import { describe, expect, it } from "vitest";

import { renderI18n } from "@/lib/i18n/test-render";
import {
  currencyDraft,
  currencyDraftInvalid,
  FormatEditor,
  syncCurrencyDraft,
  typeCurrencyDraft,
} from "./format-editor";

// The currency box of a currency format (review of #1019): it keeps a
// partial code while it is typed, and shows the format's code again when
// that changes from outside (another field, a reset).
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

  it("calls a partial code invalid, an empty box or a whole code not (review of #1019)", () => {
    expect(currencyDraftInvalid(typeCurrencyDraft("EU"))).toBe(true);
    expect(currencyDraftInvalid(typeCurrencyDraft(""))).toBe(false);
    expect(currencyDraftInvalid(typeCurrencyDraft("eur"))).toBe(false);
    const html = renderI18n(
      <FormatEditor value={{ kind: "currency" }} onChange={() => {}} />,
      "de",
    );
    expect(html).not.toContain("aria-invalid");
  });

  it("shows the code of the format it is given", () => {
    const html = (currency?: string) =>
      renderI18n(
        <FormatEditor
          value={{ kind: "currency", ...(currency ? { currency } : {}) }}
          onChange={() => {}}
        />,
        "en",
      );
    expect(html("CHF")).toContain('value="CHF"');
    expect(html()).toContain('value=""');
  });
});
