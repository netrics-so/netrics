"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";

import type {
  AppStoreAnalyticsAppStatus,
  AppStoreAnalyticsStatusResponse,
  AppStoreReviewsKeyOffer,
  EnableAppStoreAnalyticsResponse,
} from "@netrics/contracts";
import { Actions } from "@netrics/ui/components/actions";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Card } from "@netrics/ui/components/card";
import { KeyValueList } from "@netrics/ui/components/key-value-list";
import { Spinner } from "@netrics/ui/components/spinner";
import {
  StatusChip,
  type StatusTone,
} from "@netrics/ui/components/status-chip";

import { SignedKeyFields } from "../signed-key-fields";
import {
  apiErrorMessage,
  enableAppStoreAnalytics,
  getAppStoreAnalytics,
  updateConnection,
} from "@/lib/api";
import {
  REVIEWS_KEY_CHANGED_EVENT,
  reviewsKeyCredentials,
} from "@/lib/app-store-reviews";
import {
  APP_STORE_CONNECT_KEYS_URL,
  adminKeyGuide,
  adminKeyIdOf,
  analyticsLead,
  analyticsStatusLabel,
  needsEnablement,
  pausedApps,
} from "@/lib/app-store-analytics";
import {
  emptyKeyValues,
  fieldOfMessage,
  keyCredentials,
  localizedFieldLabel,
  missingKeyField,
  type SignedKeyStrategy,
} from "@/lib/signed-key";
import {
  LoadErrorBanner,
  errorDetail,
  type ErrorDetail,
} from "@/components/data-area/load-error-banner";
import { useLocale, useT } from "@/lib/i18n/client";

import { KeyFlyout } from "./key-flyout";

interface AppStoreAnalyticsPanelProps {
  workspaceId: string;
  connectionId: string;
  strategy: SignedKeyStrategy;
  /** The stored key's issuer ID: the Admin key must be of the same team. */
  issuerId: string | null;
  canUpdate: boolean;
  /** The stored key was refused: nothing can be read until it is replaced. */
  authFailed: boolean;
}

const FORM_ID = "app-store-analytics-form";

type ChipState =
  | "keyRefused"
  | "noApps"
  | "stopped"
  | "not_enabled"
  | "requested"
  | "unknown"
  | "available";

const CHIP_TONES: Record<ChipState, StatusTone> = {
  keyRefused: "warning",
  noApps: "neutral",
  stopped: "warning",
  not_enabled: "neutral",
  requested: "neutral",
  unknown: "neutral",
  available: "ok",
};

/**
 * The analytics state in a word, by the same order as the lead
 * (analyticsLead): a refused Sales key first, then a stopped request, a
 * missing one, data pending, a status Apple could not tell; available
 * only when every app has data. No status read: no chip.
 */
function chipState(
  apps: readonly Pick<AppStoreAnalyticsAppStatus, "status">[] | null,
  keyRefused: boolean,
): ChipState | null {
  if (keyRefused) return "keyRefused";
  if (!apps) return null;
  if (apps.length === 0) return "noApps";
  for (const status of [
    "stopped",
    "not_enabled",
    "requested",
    "unknown",
  ] as const)
    if (apps.some((app) => app.status === status)) return status;
  return "available";
}

/**
 * "App Store analytics" (ADR 0014, #174) on a store connection's Settings
 * (plan Task 17), one Card: the analytics state as a chip, each app's
 * status as a fact, and "Enable App Store analytics" opening a flyout for
 * the one-time step with a temporary Admin key. The key is read in the
 * browser, sent once, used by the API in memory and never stored;
 * afterwards the card says to revoke it. A Customer Support key uploaded
 * there by mistake (#715) is offered, in place, as the connection's
 * reviews key: on confirm the form's values go to the reviews key
 * update, which checks the key again before storing it.
 */
export function AppStoreAnalyticsPanel({
  workspaceId,
  connectionId,
  strategy,
  issuerId,
  canUpdate,
  authFailed,
}: AppStoreAnalyticsPanelProps) {
  const locale = useLocale();
  const t = useT("connections.appStoreAnalytics");
  const reviews = useT("connections.appStoreReviews");
  const keyStates = useT("connections.detail.signInStates");
  const initialValues = useCallback(
    () => ({
      ...emptyKeyValues(strategy),
      ...(issuerId ? { issuerId } : {}),
    }),
    [strategy, issuerId],
  );
  const [status, setStatus] = useState<AppStoreAnalyticsStatusResponse | null>(
    null,
  );
  const [loadError, setLoadError] = useState<ErrorDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(initialValues);
  const [fieldErrors, setFieldErrors] = useState<
    Record<string, string | undefined>
  >({});
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const [result, setResult] = useState<{
    response: EnableAppStoreAnalyticsResponse;
    keyId: string | null;
  } | null>(null);
  // #715: the uploaded key is a reviews key. It stays in the form's
  // values (browser memory) until the user takes or discards the offer.
  const [offer, setOffer] = useState<AppStoreReviewsKeyOffer | null>(null);
  const [reviewsStored, setReviewsStored] = useState<{
    keyId: string;
    previous: string | null;
  } | null>(null);
  const readable = canUpdate && !authFailed;

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      setStatus(await getAppStoreAnalytics(workspaceId, connectionId));
    } catch (cause) {
      setLoadError(errorDetail(cause, locale));
    } finally {
      setLoading(false);
    }
  }, [workspaceId, connectionId, locale]);

  useEffect(() => {
    if (readable) void load();
  }, [readable, load]);

  /** Closed, and the typed key forgotten. */
  function close() {
    setOpen(false);
    setValues(initialValues());
    setFieldErrors({});
    setError(null);
    setOffer(null);
  }

  /** Stores the offered key as the reviews key, from the form's values. */
  async function acceptOffer() {
    if (!offer || busy.current) return;
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      const credentials = reviewsKeyCredentials(strategy, values);
      await updateConnection(workspaceId, connectionId, { credentials });
      setReviewsStored({
        keyId: credentials.reviews.keyId ?? offer.keyId,
        previous: offer.replacesKeyId,
      });
      // The private key leaves the browser's memory with the form.
      close();
      window.dispatchEvent(new Event(REVIEWS_KEY_CHANGED_EVENT));
    } catch (cause) {
      setOffer(null);
      setError(apiErrorMessage(cause, locale));
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || offer) return;
    setError(null);
    setFieldErrors({});
    setReviewsStored(null);
    const missing = missingKeyField(strategy, values);
    if (missing) {
      setFieldErrors({
        [missing.key]:
          missing.input === "file"
            ? t("chooseAdminFile")
            : t("fieldRequired", {
                field: localizedFieldLabel(strategy, missing, locale),
              }),
      });
      return;
    }
    busy.current = true;
    setPending(true);
    try {
      const response = await enableAppStoreAnalytics(
        workspaceId,
        connectionId,
        { credentials: keyCredentials(strategy, values) },
      );
      if (response.reviewsKeyOffer) {
        // Nothing was requested or stored: ask before keeping the key.
        setOffer(response.reviewsKeyOffer);
        return;
      }
      setResult({ response, keyId: adminKeyIdOf(values) });
      // The Admin key leaves the browser's memory with the form.
      close();
      await load();
    } catch (cause) {
      const message = apiErrorMessage(cause, locale);
      const field = fieldOfMessage(message, strategy.fields);
      if (field) {
        setFieldErrors({ [field]: message });
      } else {
        setError(message);
      }
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  const apps = readable ? (status?.apps ?? null) : null;
  const paused = pausedApps(apps ?? []);
  const state = chipState(apps, authFailed);
  const keysUrl = status?.keysUrl ?? APP_STORE_CONNECT_KEYS_URL;
  const dirty = JSON.stringify(values) !== JSON.stringify(initialValues());
  // Enabling while some app needs it; who cannot (a role, a refused
  // Sales key) sees it disabled with the reason. Otherwise, or before
  // the status is known, only asking Apple again.
  const enables = !readable || (apps !== null && needsEnablement(apps));
  const blockedBy = !canUpdate
    ? t("askToEnable")
    : authFailed
      ? t("uploadKeyFirst")
      : null;
  const keysLink = (
    <a href={keysUrl} target="_blank" rel="noreferrer">
      {t("openKeys")} ↗
    </a>
  );

  return (
    <Card
      id="app-store-analytics"
      title={t("title")}
      description={analyticsLead({ apps, keyRefused: authFailed }, locale)}
      headingLevel={2}
      actions={
        state ? (
          <StatusChip tone={CHIP_TONES[state]}>{t(`chip.${state}`)}</StatusChip>
        ) : null
      }
    >
      <p className="m-0 max-w-prose text-[13px] leading-5 break-words text-ink-muted">
        {t("intro")}
      </p>

      {readable && status === null && loading ? (
        <Spinner label={t("asking")} />
      ) : null}
      {authFailed ? (
        // The cause of the paused chip, in the key's own word ("Refused",
        // as on the key card), with the way to it.
        <KeyValueList
          items={[
            {
              id: "sales-key",
              term: t("salesKey"),
              value: (
                <>
                  {keyStates("auth_failed")}{" "}
                  <a href="#replace-key">{t("goToKey")}</a>
                </>
              ),
            },
          ]}
        />
      ) : null}
      {apps && apps.length > 0 ? (
        <KeyValueList
          items={apps.map((app) => ({
            id: app.appId,
            term: app.name ?? app.appId,
            value: analyticsStatusLabel(app.status, app.latestDay, locale),
            description: [t("appId", { id: app.appId }), app.message]
              .filter(Boolean)
              .join(" · "),
          }))}
        />
      ) : null}
      {paused.length > 0 ? (
        <p className="m-0 max-w-prose text-[13px] leading-5 break-words">
          {t("pausedDetail", {
            apps: new Intl.ListFormat(locale).format(
              paused.map((app) => app.name ?? app.appId),
            ),
          })}
        </p>
      ) : null}
      {readable && loadError ? (
        <LoadErrorBanner
          title={t("loadFailed")}
          description={t("loadFailedDescription")}
          detail={loadError}
        />
      ) : null}

      {reviewsStored ? (
        <Banner
          tone="info"
          role="status"
          title={t("offer.stored", { keyId: reviewsStored.keyId })}
          action={
            reviewsStored.previous &&
            reviewsStored.previous !== reviewsStored.keyId
              ? keysLink
              : undefined
          }
        >
          {reviewsStored.previous &&
          reviewsStored.previous !== reviewsStored.keyId
            ? reviews("revokePrevious", { keyId: reviewsStored.previous })
            : null}
        </Banner>
      ) : null}

      {result ? (
        <Banner
          tone="info"
          role="status"
          title={
            result.response.apps.some((app) => app.outcome === "created")
              ? t("requested")
              : t("nothingNew")
          }
          action={
            <a href={result.response.keysUrl} target="_blank" rel="noreferrer">
              {t("openKeys")} ↗
            </a>
          }
        >
          {result.response.apps.length > 0 ? (
            <ul className="m-0 list-disc pl-5">
              {result.response.apps.map((app) => (
                <li key={app.appId}>
                  {app.name ?? app.appId}: {t(`outcomes.${app.outcome}`)}
                  {app.message ? ` — ${app.message}` : ""}
                </li>
              ))}
            </ul>
          ) : null}
          <p className="m-0">
            {result.keyId
              ? t("revokeNowKey", { keyId: result.keyId })
              : t("revokeNow")}{" "}
            {t("notStored")}
          </p>
        </Banner>
      ) : null}

      <Actions>
        {readable && (status !== null || loadError) ? (
          <Button
            variant="secondary"
            loading={loading}
            onClick={() => void load()}
          >
            {t("checkAgain")}
          </Button>
        ) : null}
        {enables ? (
          <Button
            ref={opener}
            variant="secondary"
            disabled={blockedBy !== null}
            {...(blockedBy ? { disabledReason: blockedBy } : {})}
            onClick={() => {
              setResult(null);
              setOffer(null);
              setError(null);
              setReviewsStored(null);
              setOpen(true);
            }}
          >
            {t("enable")}
          </Button>
        ) : null}
      </Actions>

      <KeyFlyout
        open={open}
        title={t("enable")}
        description={t("enableIntro")}
        formId={FORM_ID}
        dirty={dirty}
        pending={pending}
        submitLabel={t("request")}
        returnFocusTo={opener}
        onClose={close}
        onSubmit={(event) => void onSubmit(event)}
        {...(offer
          ? {
              footer: (
                <>
                  <Button
                    variant="secondary"
                    disabled={pending}
                    onClick={close}
                  >
                    {t("offer.dismiss")}
                  </Button>
                  <Button loading={pending} onClick={() => void acceptOffer()}>
                    {offer.replacesKeyId ? t("offer.replace") : t("offer.use")}
                  </Button>
                </>
              ),
            }
          : {})}
      >
        <Banner tone="info" title={t("adminOnly")} />
        <SignedKeyFields
          strategy={strategy}
          values={values}
          errors={fieldErrors}
          disabled={pending || offer !== null}
          guideOpen
          guide={adminKeyGuide(locale)}
          idPrefix="admin-"
          onChange={(key, value) => {
            setValues((current) => ({ ...current, [key]: value }));
            setFieldErrors((current) => ({ ...current, [key]: undefined }));
            setError(null);
          }}
        />
        {offer ? (
          <Banner
            tone="info"
            role="status"
            data-testid="reviews-key-offer"
            title={t("offer.title")}
          >
            <p className="m-0">{t("offer.detail", { keyId: offer.keyId })}</p>
            {offer.replacesKeyId ? (
              <p className="m-0">
                {t("offer.replaces", { keyId: offer.replacesKeyId })}
              </p>
            ) : null}
          </Banner>
        ) : null}
        {error ? (
          <Banner tone="error" role="alert" title={t("nothingStored")}>
            {error}
          </Banner>
        ) : null}
      </KeyFlyout>
    </Card>
  );
}
