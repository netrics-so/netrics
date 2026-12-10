"use client";

import {
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type ReactNode,
} from "react";

import { Actions } from "@netrics/ui/components/actions";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Disclosure } from "@netrics/ui/components/disclosure";
import { Field } from "@netrics/ui/components/field";
import { useFieldMessages } from "@netrics/ui/components/field-message";
import { Input } from "@netrics/ui/components/input";
import { Textarea } from "@netrics/ui/components/textarea";

import type { SignedKeyPairResponse } from "@netrics/contracts";

import {
  APPLE_ADS_PROVIDER,
  appleAdsCredentialsBlock,
  keyFieldHint,
  keyIdFromFileName,
  localizeSignedKeyStrategy,
  privateKeyHint,
  type SignedKeyField,
  type SignedKeyStrategy,
} from "@/lib/signed-key";
import { apiErrorMessage, generateKeyPair } from "@/lib/api";
import { copyText } from "@/lib/clipboard";
import { useLocale, useT } from "@/lib/i18n/client";
import { useViewerTimeZone } from "@/lib/viewer-time-zone";

const PEM_PLACEHOLDER =
  "-----BEGIN PRIVATE KEY-----\n…\n-----END PRIVATE KEY-----";

interface SignedKeyFieldsProps {
  strategy: SignedKeyStrategy;
  values: Record<string, string>;
  onChange: (key: string, value: string) => void;
  /** Messages from the server, per field key. */
  errors?: Record<string, string | undefined>;
  disabled?: boolean;
  /** Show the setup steps open (new connection, or a refused key). */
  guideOpen?: boolean;
  /**
   * Other setup steps than the provider's (e.g. for a temporary Admin key),
   * with their own summary line.
   */
  guide?: {
    summary: string;
    steps: readonly string[];
    links?: readonly { step: number; label: string; url: string }[];
  };
  /** Prefix of the field ids, when two key forms share a page. */
  idPrefix?: string;
  /**
   * For a provider with `generatedKeyPair` (ADR 0020 §3): the key pair
   * netrics generated in this form, if any. The private key field then
   * offers "Generate a key pair" (the default) beside pasting an existing
   * private key.
   */
  keyPair?: {
    workspaceId: string;
    value: SignedKeyPairResponse | null;
    onChange: (value: SignedKeyPairResponse | null) => void;
  };
}

/**
 * The key form of a signed-key provider (ADR 0014): the provider's setup
 * steps with deep links, its text fields with format hints, and the
 * private key as a file (read in the browser, never shown) or pasted.
 */
export function SignedKeyFields({
  strategy: serverStrategy,
  values,
  onChange,
  errors = {},
  disabled,
  guideOpen,
  guide,
  idPrefix = "",
  keyPair,
}: SignedKeyFieldsProps) {
  const locale = useLocale();
  const t = useT("connections.signedKey");
  const appleAds = useT("connections.appleAds");
  const strategy = localizeSignedKeyStrategy(serverStrategy, locale);
  const setup = guide ?? strategy.setup;
  const name = strategy.providerName ?? t("theProvider");
  const [blockFilled, setBlockFilled] = useState(false);
  /**
   * Apple Ads shows clientId, teamId and keyId as one block (#375): pasted
   * into any of the three fields, it fills all of them.
   */
  const onPasteText =
    strategy.provider === APPLE_ADS_PROVIDER
      ? (text: string): boolean => {
          const block = appleAdsCredentialsBlock(text);
          if (!block) {
            return false;
          }
          for (const [key, value] of Object.entries(block)) {
            onChange(key, value);
          }
          setBlockFilled(true);
          return true;
        }
      : undefined;
  return (
    <div className="flex min-w-0 flex-col gap-5">
      {setup ? (
        <Disclosure
          label={guide?.summary ?? t("howToCreate", { name })}
          open={guideOpen}
        >
          <ol>
            {setup.steps.map((step, index) => {
              const links = (setup.links ?? []).filter(
                (link) => link.step === index,
              );
              return (
                <li key={step}>
                  {step}
                  {links.map((link) => (
                    <span key={link.url}>
                      {" "}
                      <a href={link.url} target="_blank" rel="noreferrer">
                        {link.label} ↗
                      </a>
                    </span>
                  ))}
                </li>
              );
            })}
          </ol>
        </Disclosure>
      ) : null}
      {strategy.fields.map((field) =>
        field.input === "file" && strategy.generatedKeyPair && keyPair ? (
          <GeneratedKeyPairField
            key={field.key}
            providerName={name}
            provider={strategy.provider}
            keyPair={keyPair}
            error={errors[field.key]}
            disabled={disabled}
            onPaste={() => onChange(field.key, "")}
          >
            <KeyFileField
              field={field}
              value={values[field.key] ?? ""}
              error={errors[field.key]}
              disabled={disabled}
              onChange={(value) => onChange(field.key, value)}
              onFileName={() => undefined}
            />
          </GeneratedKeyPairField>
        ) : field.input === "file" ? (
          <KeyFileField
            key={field.key}
            field={field}
            value={values[field.key] ?? ""}
            error={errors[field.key]}
            disabled={disabled}
            onChange={(value) => onChange(field.key, value)}
            onFileName={(fileName, previousName) => {
              // AuthKey_<Key ID>.p8: fill the key ID from the name when it
              // is empty or was filled from the previous file.
              const keyId = keyIdFromFileName(fileName);
              const current = (values.keyId ?? "").trim().toUpperCase();
              const previous = previousName
                ? keyIdFromFileName(previousName)
                : null;
              if (
                keyId &&
                strategy.fields.some((other) => other.key === "keyId") &&
                (current === "" || current === previous)
              ) {
                onChange("keyId", keyId);
              }
            }}
          />
        ) : (
          <KeyTextField
            key={field.key}
            idPrefix={idPrefix}
            provider={strategy.provider}
            field={field}
            value={values[field.key] ?? ""}
            error={errors[field.key]}
            disabled={disabled}
            onChange={(value) => {
              setBlockFilled(false);
              onChange(field.key, value);
            }}
            {...(onPasteText ? { onPasteText } : {})}
          />
        ),
      )}
      {blockFilled ? (
        <p className="m-0 text-xs leading-4 text-ink-muted" role="status">
          ✓ {appleAds("blockFilled")}
        </p>
      ) : null}
    </div>
  );
}

function KeyTextField({
  idPrefix,
  provider,
  field,
  value,
  error,
  disabled,
  onChange,
  onPasteText,
}: {
  idPrefix: string;
  provider: string;
  field: SignedKeyField;
  value: string;
  error: string | undefined;
  disabled: boolean | undefined;
  onChange: (value: string) => void;
  /** Handles pasted text itself (true), e.g. a block of several IDs. */
  onPasteText?: (text: string) => boolean;
}) {
  const locale = useLocale();
  const id = `${idPrefix}key-${field.key}`;
  const [touched, setTouched] = useState(false);
  // Apple Ads is checked as you type: only what can no longer become valid
  // until the field is left, then the full format.
  const hint =
    touched || provider === APPLE_ADS_PROVIDER
      ? keyFieldHint(provider, field.key, value, locale, { partial: !touched })
      : null;
  const problem = error ?? hint;
  return (
    <Field
      label={field.label}
      description={field.description}
      {...(problem ? { error: problem } : {})}
    >
      <Input
        id={id}
        type="text"
        value={value}
        placeholder={field.placeholder}
        autoComplete="off"
        spellCheck={false}
        disabled={disabled}
        onBlur={() => setTouched(true)}
        onPaste={(event) => {
          if (onPasteText?.(event.clipboardData.getData("text"))) {
            event.preventDefault();
          }
        }}
        onChange={(event) => onChange(event.target.value)}
      />
    </Field>
  );
}

/**
 * The private key: a file picker that reads the file in the browser, or a
 * paste box. The key text is held only in the form state and is never
 * rendered back once chosen.
 */
function KeyFileField({
  field,
  value,
  error,
  disabled,
  onChange,
  onFileName,
}: {
  field: SignedKeyField;
  value: string;
  error: string | undefined;
  disabled: boolean | undefined;
  onChange: (value: string) => void;
  onFileName: (name: string, previousName: string | null) => void;
}) {
  const locale = useLocale();
  const t = useT("connections.signedKey");
  const id = useId();
  const labelId = `${id}label`;
  const fileInput = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<"file" | "paste">("file");
  const [fileName, setFileName] = useState<string | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const hint = readError ?? privateKeyHint(value, field.maxBytes, locale);
  const problem = error ?? hint;

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // The same file can be chosen again after a change.
    event.target.value = "";
    if (!file) {
      return;
    }
    setReadError(null);
    if (file.size > field.maxBytes) {
      setFileName(null);
      onChange("");
      setReadError(
        t("fileTooLarge", {
          file: file.name,
          kib: Math.round(field.maxBytes / 1024),
        }),
      );
      return;
    }
    try {
      const text = await file.text();
      setFileName(file.name);
      onChange(text);
      onFileName(file.name, fileName);
    } catch {
      setFileName(null);
      onChange("");
      setReadError(t("fileUnreadable", { file: file.name }));
    }
  }

  function switchTo(next: "file" | "paste") {
    setMode(next);
    setFileName(null);
    setReadError(null);
    onChange("");
  }

  const loaded = fileName !== null && value !== "";
  if (mode === "paste")
    return (
      <div className="flex min-w-0 flex-col gap-2">
        <Field
          label={field.label}
          description={t("pasteHelp")}
          {...(problem ? { error: problem } : {})}
        >
          <Textarea
            id={id}
            rows={6}
            value={value}
            placeholder={PEM_PLACEHOLDER}
            autoComplete="off"
            spellCheck={false}
            disabled={disabled}
            className="font-mono"
            onChange={(event) => onChange(event.target.value)}
          />
        </Field>
        <Actions>
          <Button
            variant="ghost"
            size="small"
            disabled={disabled}
            onClick={() => switchTo("file")}
          >
            {t("fileInstead")}
          </Button>
        </Actions>
      </div>
    );
  return (
    <KeyFilePicker
      labelId={labelId}
      label={field.label}
      description={field.description}
      error={problem}
    >
      {(describedBy) => (
        <>
          {/* The native picker would still say "no file chosen" after the
              file is read: a button opens it instead. The input stays in
              the page (hidden, out of the tab order) for the picker. */}
          <input
            ref={fileInput}
            id={id}
            className="sr-only"
            type="file"
            tabIndex={-1}
            aria-hidden="true"
            accept=".p8,.pem,.txt,application/x-pem-file"
            disabled={disabled}
            onChange={onFile}
          />
          <Actions>
            <Button
              variant="secondary"
              icon="plus"
              disabled={disabled}
              aria-describedby={describedBy}
              onClick={() => fileInput.current?.click()}
            >
              {loaded ? t("chooseAnotherFile") : t("chooseFile")}
            </Button>
            <Button
              variant="ghost"
              disabled={disabled}
              onClick={() => switchTo("paste")}
            >
              {t("pasteInstead")}
            </Button>
          </Actions>
          {loaded ? (
            <p
              className="m-0 text-[13px] leading-5 break-words hyphens-auto text-ink"
              role="status"
            >
              ✓{" "}
              {t("fileRead", {
                file: fileName,
                bytes: new TextEncoder().encode(value).length,
              })}
            </p>
          ) : null}
        </>
      )}
    </KeyFilePicker>
  );
}

/**
 * The private key's file picker as a named group: the field's label, the
 * buttons, and the description or error line under them, which describe
 * the button that opens the picker.
 */
function KeyFilePicker({
  labelId,
  label,
  description,
  error,
  children,
}: {
  labelId: string;
  label: string;
  description: string;
  error: string | null;
  children: (describedBy: string | undefined) => ReactNode;
}) {
  const { describedBy, messages } = useFieldMessages({
    description,
    ...(error ? { error } : {}),
  });
  return (
    <div
      role="group"
      aria-labelledby={labelId}
      className="flex min-w-0 flex-col gap-1.5"
    >
      <span
        id={labelId}
        className="text-[13px] leading-5 font-[560] break-words hyphens-auto text-ink"
      >
        {label}
      </span>
      {children(describedBy)}
      {messages}
    </div>
  );
}

/**
 * The private key of a provider that takes a public key (ADR 0020 §3):
 * netrics generates the pair, shows the public key with a Copy button, and
 * keeps the private key on the server (it is never shown, not even once).
 * "I already have a private key" switches to the paste form instead.
 */
function GeneratedKeyPairField({
  providerName,
  provider,
  keyPair,
  error,
  disabled,
  onPaste,
  children,
}: {
  providerName: string;
  provider: string;
  keyPair: NonNullable<SignedKeyFieldsProps["keyPair"]>;
  error: string | undefined;
  disabled: boolean | undefined;
  /** Clears the pasted key when switching back to a generated pair. */
  onPaste: () => void;
  children: ReactNode;
}) {
  const locale = useLocale();
  // The pair's expiry, in the viewer's zone (#749).
  const timeZone = useViewerTimeZone();
  const t = useT("connections.signedKey.keyPair");
  const id = useId();
  const [mode, setMode] = useState<"generate" | "existing">("generate");
  const [pending, setPending] = useState(false);
  const [copied, setCopied] = useState<"copied" | "failed" | null>(null);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const pair = keyPair.value;

  async function onGenerate() {
    setPending(true);
    setGenerateError(null);
    setCopied(null);
    try {
      keyPair.onChange(await generateKeyPair(keyPair.workspaceId, provider));
    } catch (cause) {
      setGenerateError(apiErrorMessage(cause, locale));
    } finally {
      setPending(false);
    }
  }

  async function onCopy() {
    if (!pair) {
      return;
    }
    setCopied((await copyText(pair.publicKey)) ? "copied" : "failed");
  }

  if (mode === "existing") {
    return (
      <div className="flex min-w-0 flex-col gap-2">
        {children}
        <Actions>
          <Button
            variant="ghost"
            size="small"
            disabled={disabled}
            onClick={() => {
              onPaste();
              setMode("generate");
            }}
          >
            {t("generateInstead")}
          </Button>
        </Actions>
      </div>
    );
  }

  const problem = generateError ?? (pair ? null : (error ?? null));
  const haveKey = (
    <Button
      variant="ghost"
      size="small"
      disabled={disabled || pending}
      onClick={() => {
        keyPair.onChange(null);
        setCopied(null);
        setGenerateError(null);
        setMode("existing");
      }}
    >
      {t("haveKey")}
    </Button>
  );
  if (pair)
    return (
      <div className="flex min-w-0 flex-col gap-3">
        <Field
          label={t("publicKey")}
          description={`${t("pasteAt", { name: providerName })} ${t(
            "privateKeyStays",
            {
              expires: new Date(pair.expiresAt).toLocaleString(locale, {
                dateStyle: "medium",
                timeStyle: "short",
                timeZone,
              }),
            },
          )}`}
          {...(problem ? { error: problem } : {})}
        >
          <Textarea
            id={id}
            rows={5}
            readOnly
            value={pair.publicKey}
            spellCheck={false}
            className="font-mono"
            onFocus={(event) => event.currentTarget.select()}
          />
        </Field>
        <Actions>
          <Button icon="copy" disabled={disabled} onClick={onCopy}>
            {t("copy")}
          </Button>
          {haveKey}
        </Actions>
        {copied ? (
          <p
            className="m-0 text-[13px] leading-5 break-words text-ink-muted"
            role="status"
          >
            {copied === "copied" ? t("copied") : t("copyFailed")}
          </p>
        ) : null}
      </div>
    );
  return (
    <div
      role="group"
      aria-labelledby={`${id}label`}
      className="flex min-w-0 flex-col gap-3"
    >
      <span
        id={`${id}label`}
        className="text-[13px] leading-5 font-[560] break-words hyphens-auto text-ink"
      >
        {t("publicKey")}
      </span>
      <p className="m-0 text-[13px] leading-5 break-words hyphens-auto text-ink-muted">
        {t("intro", { name: providerName })}
      </p>
      <Actions>
        <Button loading={pending} disabled={disabled} onClick={onGenerate}>
          {pending ? t("generating") : t("generate")}
        </Button>
        {haveKey}
      </Actions>
      {problem ? <Banner tone="error" role="alert" title={problem} /> : null}
    </div>
  );
}
