"use client";

import { useState, type ReactElement } from "react";

import {
  TERMS_ACCEPTED_HEADER,
  termsAcceptedValue,
  type Terms,
} from "@netrics/contracts";
import { Checkbox } from "@netrics/ui/components/checkbox";
import { TextLink } from "@netrics/ui/components/text-link";

import { useT } from "@/lib/i18n/client";

/*
 * The terms box of a form that creates an account (spec "Create account",
 * "Terms acceptance"), on an installation that publishes both addresses
 * (`setup.terms`): "I agree to the Terms and the Privacy Policy.", the two
 * names as links to the two addresses in a new tab. A required Checkbox
 * named "terms", never ticked in advance: the person ticks it. The form
 * checks it before it sends (useEntryForm's field "terms") and sends the
 * two addresses it showed in the header (termsHeaders).
 *
 * When the addresses change while the page is open (the server answers
 * TERMS_NOT_ACCEPTED and the page refreshes), the box is unticked again
 * under the new links: what was accepted were the old ones. It keeps its
 * element, so the focus the error gave it stays.
 */

/**
 * The header a sign-up sends: the two addresses the page showed, as
 * `termsAcceptedValue` writes them; none on an installation without terms.
 */
export function termsHeaders(terms: Terms | null): Record<string, string> {
  return terms ? { [TERMS_ACCEPTED_HEADER]: termsAcceptedValue(terms) } : {};
}

export function TermsField({
  terms,
  error,
  disabled = false,
}: {
  terms: Terms;
  error?: string;
  disabled?: boolean;
}): ReactElement {
  const t = useT("signup");
  const shown = termsAcceptedValue(terms);
  const [ticked, setTicked] = useState(false);
  const [acceptedFor, setAcceptedFor] = useState(shown);
  // New addresses: the box starts unticked again (state adjusted during
  // render, not in an effect: no frame shows the old tick).
  if (acceptedFor !== shown) {
    setAcceptedFor(shown);
    setTicked(false);
  }
  const link = (key: "terms" | "privacy", href: string, text: string) => (
    <TextLink key={key} href={href} target="_blank" rel="noreferrer">
      {text}
    </TextLink>
  );
  return (
    <Checkbox
      name="terms"
      required
      checked={ticked}
      onCheckedChange={setTicked}
      disabled={disabled}
      label={t.rich("terms", {
        terms: link("terms", terms.termsUrl, t("termsLink")),
        privacy: link("privacy", terms.privacyUrl, t("privacyLink")),
      })}
      data-testid="terms-field"
      {...(error ? { error } : {})}
    />
  );
}
