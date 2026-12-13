// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import type { Locale } from "@netrics/domain";

import { mountI18n } from "@/lib/i18n/test-render";
import { customApiDe } from "@/messages/custom-api/de";
import { customApiEn } from "@/messages/custom-api/en";
import { byLabel, byRole, hasText } from "@/test/roles";

import { OAuthSignIn } from "./step-login";
import { W } from "./test-fixtures";

// The OAuth sign-in part of the Login step (plan Task 22: the redirect URL
// as a read-only field with Copy, and package Buttons), found by role.

let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
  document.body.innerHTML = "";
});

describe("the Login step's OAuth sign-in", () => {
  it.each<Locale>(["en", "de"])(
    "shows the redirect URL and the sign-in button (%s)",
    async (locale) => {
      const c = (locale === "de" ? customApiDe : customApiEn).customApi.login;
      const redirect = "https://app.example.test/oauth/custom/callback";
      mounted = await mountI18n(
        <OAuthSignIn
          workspaceId={W}
          ready
          pending={false}
          onSignIn={() => {}}
          redirectUri={redirect}
        />,
        locale,
      );
      // The URL to register, read-only, and the button that copies it.
      expect((byLabel(c.redirectUrl) as HTMLInputElement).value).toBe(redirect);
      expect(byRole("button", c.copy)).toBeTruthy();
      expect(
        hasText(
          locale === "en"
            ? "netrics can't register an app for an API it doesn't know."
            : "netrics kann keine App für eine API registrieren, die es nicht kennt.",
        ),
      ).toBe(true);
      expect(byRole("button", c.signIn)).toBeTruthy();
    },
  );
});
