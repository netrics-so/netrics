"use client";

import { Disclosure } from "@netrics/ui/components/disclosure";
import { Field } from "@netrics/ui/components/field";
import { SecretInput } from "@netrics/ui/components/secret-input";
import { useState } from "react";

import type { ConnectorAuthStrategy } from "@netrics/contracts";

import { useT } from "@/lib/i18n/client";

interface TokenFieldProps {
  id: string;
  strategy: ConnectorAuthStrategy | undefined;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  /** Editing an existing connection: empty keeps the stored token. */
  replacing?: boolean;
  /** Show the setup steps open (new connection, or a rejected token). */
  guideOpen?: boolean;
  /** Why the provider refused the token, at the field. */
  error?: string | undefined;
}

/**
 * The access-token input with the connector's setup guide. The token is
 * masked and write-only (a stored one is never filled in), and it is no
 * password field: no password manager fills, generates or saves it
 * (SecretInput).
 */
export function TokenField({
  id,
  strategy,
  value,
  onChange,
  disabled,
  replacing,
  guideOpen,
  error,
}: TokenFieldProps) {
  const t = useT("connections.token");
  const common = useT("common");
  // The setup steps: open at first when asked, and opened again whenever
  // guideOpen turns true (a refused token); the user opens and closes them.
  const [howToOpen, setHowToOpen] = useState(Boolean(guideOpen));
  const [askedOpen, setAskedOpen] = useState(guideOpen);
  if (askedOpen !== guideOpen) {
    setAskedOpen(guideOpen);
    if (guideOpen) setHowToOpen(true);
  }
  const label = strategy?.tokenLabel ?? t("accessToken");
  const setup = strategy?.setup;
  const description =
    [replacing ? t("keepCurrent") : null, strategy?.tokenDescription]
      .filter(Boolean)
      .join(" ") || undefined;
  const fieldLabel = replacing
    ? t("newLabel", { label: label.toLowerCase() })
    : label;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {setup ? (
        <Disclosure
          label={t("howTo")}
          open={howToOpen}
          onOpenChange={setHowToOpen}
        >
          <ol>
            {setup.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          {setup.url ? (
            <p>
              <a href={setup.url} target="_blank" rel="noreferrer">
                {t("openPage")}
              </a>
            </p>
          ) : null}
        </Disclosure>
      ) : null}
      <Field
        label={fieldLabel}
        {...(description ? { description } : {})}
        {...(error ? { error } : {})}
      >
        <SecretInput
          id={id}
          revealLabel={common("showSecret", { label: fieldLabel })}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
        />
      </Field>
    </div>
  );
}
