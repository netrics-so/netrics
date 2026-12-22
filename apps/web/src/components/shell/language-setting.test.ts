import { describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api";
import { apiErrorsEn } from "@/messages/api-errors/en";
import { authDe } from "@/messages/auth/de";
import { authEn } from "@/messages/auth/en";

const setMyLocale = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  setMyLocale: (...args: unknown[]) => setMyLocale(...args) as unknown,
}));

const { languageSaveFailure, saveLanguage } =
  await import("./language-setting");

/*
 * The one saving of the user's language (the account menu, the Account
 * page, the command palette): what a failure says, never the browser's
 * or the runtime's own text.
 */
describe("saveLanguage", () => {
  it("stores, then refreshes; null when it worked", async () => {
    setMyLocale.mockResolvedValue({});
    const refresh = vi.fn();
    expect(await saveLanguage("de", refresh, "en")).toBeNull();
    expect(setMyLocale).toHaveBeenCalledWith("de");
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("a request that never arrived says so in the page's language, not the browser's text", async () => {
    setMyLocale.mockRejectedValue(new TypeError("Failed to fetch"));
    const refresh = vi.fn();
    expect(await saveLanguage("de", refresh, "en")).toBe(
      authEn.authErrors.network,
    );
    expect(await saveLanguage(null, refresh, "de")).toBe(
      authDe.authErrors.network,
    );
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("languageSaveFailure", () => {
  it("words the API's refusal, the network and anything else from the catalogs", () => {
    expect(languageSaveFailure(new ApiError(403, "forbidden"), "en")).toBe(
      apiErrorsEn.apiErrors.forbidden,
    );
    expect(languageSaveFailure(new TypeError("NetworkError"), "en")).toBe(
      authEn.authErrors.network,
    );
    const odd = languageSaveFailure(new Error("RAW-MARKER-17"), "en");
    expect(odd).toBe(apiErrorsEn.apiErrors.generic);
    expect(languageSaveFailure("RAW-MARKER-17", "en")).not.toContain(
      "RAW-MARKER",
    );
  });
});
