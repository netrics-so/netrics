import { describe, expect, it } from "vitest";
import { ZodError } from "zod";

import { ApiError } from "./api";
import { refusedAction, type RefusedWords } from "./refused-action";

const words: RefusedWords = (kind) =>
  kind === "forbidden" ? "Your role changed." : "It is gone.";

describe("refusedAction", () => {
  it("403 is the area's forbidden words, 404 its gone words, whatever the code", () => {
    expect(refusedAction(new ApiError(403, "forbidden"), words)).toBe(
      "Your role changed.",
    );
    expect(refusedAction(new ApiError(404, "project_not_found"), words)).toBe(
      "It is gone.",
    );
    expect(refusedAction(new ApiError(404, "workspace_not_found"), words)).toBe(
      "It is gone.",
    );
  });

  it("every other failure is the caller's: null", () => {
    for (const error of [
      new ApiError(409, "last_owner"),
      new ApiError(429, "rate_limited"),
      new ApiError(500, "internal_error"),
      new ApiError(502, "api_unreachable"),
      new TypeError("Failed to fetch"),
      new ZodError([]),
      null,
    ])
      expect(refusedAction(error, words)).toBeNull();
  });
});
