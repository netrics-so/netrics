import { describe, expect, it } from "vitest";

import { ApiError } from "@/lib/api";

import { errorDetail } from "./load-error-banner";

// What a panel's failed request shows as its detail line, and whether it
// is marked as English in a German page (plan Task 18).
describe("errorDetail", () => {
  it("marks a provider's own words and a network error as English in German", () => {
    expect(
      errorDetail(
        new ApiError(502, "Apple answered 503 Service Unavailable"),
        "de",
      ),
    ).toEqual({
      text: "Apple answered 503 Service Unavailable",
      english: true,
    });
    expect(errorDetail(new TypeError("Failed to fetch"), "de")).toEqual({
      text: "Failed to fetch",
      english: true,
    });
  });

  it("never marks the catalog's own words: a code, or something thrown that is not an Error", () => {
    expect(
      errorDetail(new ApiError(404, "record_not_found"), "de").english,
    ).toBe(false);
    const thrown = errorDetail("not an error", "de");
    expect(thrown.english).toBe(false);
    expect(thrown.text).not.toBe("not an error");
  });

  it("marks nothing in an English page", () => {
    expect(errorDetail(new TypeError("Failed to fetch"), "en").english).toBe(
      false,
    );
  });
});
