// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { TERMS_ACCEPTED_HEADER, type Terms } from "@netrics/contracts";

import { mountI18n, renderI18n } from "@/lib/i18n/test-render";

import { TermsField, termsHeaders } from "./terms-field";

/* Invented addresses (the hosted service's are never written here). */
const TERMS: Terms = {
  termsUrl: "https://example.org/terms",
  privacyUrl: "https://example.org/privacy",
};
const NEWER: Terms = {
  termsUrl: "https://example.org/terms-2",
  privacyUrl: "https://example.org/privacy-2",
};

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

const box = () => document.querySelector<HTMLElement>('[role="checkbox"]')!;

describe("termsHeaders", () => {
  it("is empty without terms", () => {
    expect(termsHeaders(null)).toEqual({});
  });

  it("holds the two addresses, terms first, one space between", () => {
    expect(termsHeaders(TERMS)).toEqual({
      [TERMS_ACCEPTED_HEADER]:
        "https://example.org/terms https://example.org/privacy",
    });
    expect(TERMS_ACCEPTED_HEADER).toBe("x-netrics-terms-accepted");
  });
});

describe("TermsField", () => {
  it("a required box named terms, not ticked, the two names linking out in a new tab", () => {
    const html = renderI18n(<TermsField terms={TERMS} />);
    expect(html).toMatch(/role="checkbox"[^>]*aria-checked="false"/);
    expect(html).toContain('aria-required="true"');
    const input = html.match(/<input[^>]*name="terms"[^>]*>/)![0];
    expect(input).not.toContain("checked");
    expect(input).toContain('required=""');
    expect(html).toMatch(
      /<a href="https:\/\/example.org\/terms" target="_blank" rel="noreferrer"[^>]*>Terms<\/a>/,
    );
    expect(html).toMatch(
      /<a href="https:\/\/example.org\/privacy" target="_blank" rel="noreferrer"[^>]*>Privacy Policy<\/a>/,
    );
  });

  it("words the box in both languages", async () => {
    ({ unmount } = await mountI18n(<TermsField terms={TERMS} />));
    const name = () =>
      document.getElementById(box().getAttribute("aria-labelledby")!)!
        .textContent;
    expect(name()).toBe("I agree to the Terms and the Privacy Policy.");
    await unmount();
    ({ unmount } = await mountI18n(<TermsField terms={TERMS} />, "de"));
    expect(name()).toBe(
      "Ich stimme den Nutzungsbedingungen und der Datenschutzerklärung zu.",
    );
  });

  it("its error describes the box and marks it invalid", () => {
    const html = renderI18n(
      <TermsField terms={TERMS} error="Tick the box to create your account." />,
    );
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain("Tick the box to create your account.");
  });

  it("new addresses untick it and keep its element (and focus)", async () => {
    let show: (terms: Terms) => void = () => {};
    function Host() {
      const [terms, setTerms] = useState(TERMS);
      show = setTerms;
      return <TermsField terms={terms} />;
    }
    ({ unmount } = await mountI18n(<Host />));
    const before = box();
    await act(async () => before.click());
    expect(before.getAttribute("aria-checked")).toBe("true");
    before.focus();
    await act(async () => show(NEWER));
    expect(box()).toBe(before);
    expect(box().getAttribute("aria-checked")).toBe("false");
    expect(document.activeElement).toBe(before);
    expect(
      document.querySelector('a[href="https://example.org/terms-2"]'),
    ).not.toBeNull();
  });
});
