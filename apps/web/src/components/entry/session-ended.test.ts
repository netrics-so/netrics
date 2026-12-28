import { describe, expect, it } from "vitest";

import { ApiError } from "@/lib/api";
import { apiErrorsDe } from "@/messages/api-errors/de";
import { apiErrorsEn } from "@/messages/api-errors/en";
import { authDe } from "@/messages/auth/de";
import { authEn } from "@/messages/auth/en";

import { sessionEnded } from "./session-ended";

describe("sessionEnded", () => {
  it("is a 401 answer only", () => {
    expect(sessionEnded(new ApiError(401, "unauthorized"))).toBe(true);
    expect(sessionEnded(new ApiError(403, "forbidden"))).toBe(false);
    expect(sessionEnded(new ApiError(502, "api_unreachable"))).toBe(false);
    expect(sessionEnded(new TypeError("Failed to fetch"))).toBe(false);
  });

  it("the two catalogs say an ended session in one sentence", () => {
    expect(apiErrorsEn.apiErrors.unauthorized).toBe(
      authEn.authErrors.sessionExpired,
    );
    expect(apiErrorsDe.apiErrors.unauthorized).toBe(
      authDe.authErrors.sessionExpired,
    );
  });
});
