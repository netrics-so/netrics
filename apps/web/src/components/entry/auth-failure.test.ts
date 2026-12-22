import { describe, expect, it } from "vitest";

import type { Locale } from "@netrics/domain";

import { authErrorMessage, type AuthAction } from "@/lib/auth-errors";

import { authFailure } from "./auth-failure";

const LOCALES: Locale[] = ["en", "de"];

describe("authFailure", () => {
  for (const locale of LOCALES) {
    describe(locale, () => {
      const cases: {
        error: { status?: number; code?: string };
        action: AuthAction;
        field: string | undefined;
      }[] = [
        {
          error: { status: 422, code: "USER_ALREADY_EXISTS" },
          action: "signUp",
          field: "email",
        },
        {
          error: { status: 422, code: "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL" },
          action: "signUp",
          field: "email",
        },
        {
          error: { status: 400, code: "INVALID_EMAIL" },
          action: "signIn",
          field: "email",
        },
        {
          error: { status: 400, code: "PASSWORD_TOO_SHORT" },
          action: "signUp",
          field: "password",
        },
        {
          error: { status: 400, code: "PASSWORD_TOO_LONG" },
          action: "signUp",
          field: "password",
        },
        {
          error: { status: 400, code: "TERMS_NOT_ACCEPTED" },
          action: "signUp",
          field: "terms",
        },
        { error: { status: 403 }, action: "setup", field: "token" },
        {
          error: { status: 403, code: "SOMETHING" },
          action: "setup",
          field: "token",
        },
        // 403 is the token's on the first setup only.
        { error: { status: 403 }, action: "signIn", field: undefined },
        {
          error: { status: 401, code: "INVALID_EMAIL_OR_PASSWORD" },
          action: "signIn",
          field: undefined,
        },
        { error: { status: 429 }, action: "signIn", field: undefined },
        // A 429 is never a field's, whatever its code.
        {
          error: { status: 429, code: "PASSWORD_TOO_SHORT" },
          action: "signUp",
          field: undefined,
        },
        {
          error: { status: 429, code: "TERMS_NOT_ACCEPTED" },
          action: "signUp",
          field: undefined,
        },
        { error: { status: 500 }, action: "signUp", field: undefined },
        { error: {}, action: "signIn", field: undefined },
      ];
      for (const { error, action, field } of cases) {
        it(`${error.status ?? "-"} ${error.code ?? "-"} on ${action} → ${field ?? "no field"}`, () => {
          const failure = authFailure(error, locale, action);
          expect(failure.field).toBe(field);
          expect(failure.message).toBe(authErrorMessage(error, locale, action));
        });
      }

      it("429 says too many attempts in the Banner", () => {
        const failure = authFailure({ status: 429 }, locale, "signIn");
        expect(failure).toEqual({
          message:
            locale === "de"
              ? "Zu viele Versuche. Warte ein paar Minuten und versuch es dann noch einmal."
              : "Too many attempts. Wait a few minutes and try again.",
        });
      });

      it("a wrong password and an unknown address give the same failure", () => {
        expect(
          authFailure(
            { status: 401, code: "INVALID_EMAIL_OR_PASSWORD" },
            locale,
            "signIn",
          ),
        ).toEqual(
          authFailure(
            { status: 401, code: "INVALID_PASSWORD" },
            locale,
            "signIn",
          ),
        );
      });
    });
  }

  it("no result holds the error's own message", () => {
    const marker = "LIBRARY-MESSAGE-7f3a <a@example.org>";
    for (const locale of LOCALES)
      for (const action of [
        "signIn",
        "signUp",
        "setup",
        "changePassword",
      ] as const)
        for (const code of [
          undefined,
          "INVALID_EMAIL_OR_PASSWORD",
          "USER_ALREADY_EXISTS",
          "INVALID_EMAIL",
          "PASSWORD_TOO_SHORT",
          "TERMS_NOT_ACCEPTED",
          "UNKNOWN_CODE",
        ])
          for (const status of [undefined, 400, 403, 422, 429, 500]) {
            const failure = authFailure(
              { status, code, message: marker },
              locale,
              action,
            );
            expect(JSON.stringify(failure)).not.toContain("LIBRARY-MESSAGE");
            expect(JSON.stringify(failure)).not.toContain("a@example.org");
          }
  });
});
