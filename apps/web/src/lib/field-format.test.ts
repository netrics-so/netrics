import { describe, expect, it } from "vitest";

import {
  currencyDraft,
  currencyDraftInvalid,
  formatChoice,
  syncCurrencyDraft,
  typeCurrencyDraft,
} from "./field-format";

// Moved with the helpers from format-editor.test.tsx and
// format-field.test.tsx (web UI redesign, stage 5, Task 16): the currency
// box of a currency format (review of #1019) keeps a partial code while it
// is typed, and shows the format's code again when that changes from
// outside (another field, a reset).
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
  });
});

describe("the format list's choice", () => {
  it("splits percent by its base, and none is empty", () => {
    expect(formatChoice({ kind: "percent", base: "ratio" })).toBe(
      "percentRatio",
    );
    expect(formatChoice({ kind: "percent", base: "points" })).toBe(
      "percentPoints",
    );
    expect(formatChoice({ kind: "currency" })).toBe("currency");
    expect(formatChoice(null)).toBe("");
  });
});
