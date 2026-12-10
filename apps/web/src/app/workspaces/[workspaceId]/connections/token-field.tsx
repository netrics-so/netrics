"use client";

import { Disclosure } from "@netrics/ui/components/disclosure";
import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";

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
 * a password field: never shown, and a stored one is never filled in.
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
  const label = strategy?.tokenLabel ?? t("accessToken");
  const setup = strategy?.setup;
  const description =
    [replacing ? t("keepCurrent") : null, strategy?.tokenDescription]
      .filter(Boolean)
      .join(" ") || undefined;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {setup ? (
        <Disclosure label={t("howTo")} open={guideOpen}>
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
        label={
          replacing ? t("newLabel", { label: label.toLowerCase() }) : label
        }
        {...(description ? { description } : {})}
        {...(error ? { error } : {})}
      >
        <Input
          id={id}
          type="password"
          value={value}
          // Never a saved browser password: "new-password" keeps browsers
          // from filling one in ("off" is ignored for passwords), and the
          // password managers' own markers keep theirs out.
          autoComplete="new-password"
          data-1p-ignore="true"
          data-lpignore="true"
          data-bwignore="true"
          spellCheck={false}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
        />
      </Field>
    </div>
  );
}
