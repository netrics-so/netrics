"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";

import type { AppStoreReviewsStatusResponse } from "@netrics/contracts";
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
import { useConfirmation } from "@/components/confirm-dialog";
import {
  apiErrorMessage,
  getAppStoreReviews,
  updateConnection,
} from "@/lib/api";
import {
  REMOVE_REVIEWS_KEY,
  REVIEWS_KEY_CHANGED_EVENT,
  reviewsKeyGuide,
  reviewsKeyCredentials,
  reviewsKeyStrategy,
  reviewsLead,
  reviewsStatusLabel,
  type ReviewsStatus,
} from "@/lib/app-store-reviews";
import {
  emptyKeyValues,
  fieldOfMessage,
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

interface AppStoreReviewsPanelProps {
  workspaceId: string;
  connectionId: string;
  strategy: SignedKeyStrategy;
  canUpdate: boolean;
}

type Outcome =
  | { kind: "stored"; keyId: string | null; previous: string | null }
  | { kind: "removed"; keyId: string | null };

const FORM_ID = "app-store-reviews-form";

const CHIP_TONES: Record<ReviewsStatus, StatusTone> = {
  not_configured: "neutral",
  active: "ok",
  paused: "warning",
  unknown: "neutral",
};

/**
 * "App Store ratings and reviews" (ADR 0014 decision 2, #190) on a store
 * connection's Settings (plan Task 17), one Card: the optional second key
 * with the Customer Support role, its state as a chip and which key it is
 * as a fact. Adding or replacing it opens a flyout; the key is checked
 * with Apple before it is stored next to the Sales key. Removing it asks
 * first. Without it, the connection works as before; a paused reviews key
 * stops only the reviews, so it is the chip and Apple's reason here, not
 * an alert.
 */
export function AppStoreReviewsPanel({
  workspaceId,
  connectionId,
  strategy,
  canUpdate,
}: AppStoreReviewsPanelProps) {
  const locale = useLocale();
  const t = useT("connections.appStoreReviews");
  const shared = useT("connections.appStoreAnalytics");
  const common = useT("common");
  const keyStrategy = useMemo(
    () => reviewsKeyStrategy(strategy, locale),
    [strategy, locale],
  );
  const guide = reviewsKeyGuide(locale);
  const confirm = useConfirmation();
  const [status, setStatus] = useState<AppStoreReviewsStatusResponse | null>(
    null,
  );
  const [loadError, setLoadError] = useState<ErrorDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(() => emptyKeyValues(keyStrategy));
  const [fieldErrors, setFieldErrors] = useState<
    Record<string, string | undefined>
  >({});
  const [error, setError] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [removing, setRemoving] = useState(false);
  const busy = useRef(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      setStatus(await getAppStoreReviews(workspaceId, connectionId));
    } catch (cause) {
      setLoadError(errorDetail(cause, locale));
    } finally {
      setLoading(false);
    }
  }, [workspaceId, connectionId, locale]);

  useEffect(() => {
    if (canUpdate) void load();
  }, [canUpdate, load]);

  // The analytics card stored a key it was offered (#715).
  useEffect(() => {
    if (!canUpdate) return;
    const reload = () => {
      setOutcome(null);
      void load();
    };
    window.addEventListener(REVIEWS_KEY_CHANGED_EVENT, reload);
    return () => window.removeEventListener(REVIEWS_KEY_CHANGED_EVENT, reload);
  }, [canUpdate, load]);

  /** Closed, and the typed key forgotten. */
  function close() {
    setOpen(false);
    setValues(emptyKeyValues(keyStrategy));
    setFieldErrors({});
    setError(null);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    setError(null);
    setFieldErrors({});
    const missing = missingKeyField(keyStrategy, values);
    if (missing) {
      setFieldErrors({
        [missing.key]:
          missing.input === "file"
            ? t("chooseFile")
            : shared("fieldRequired", {
                field: localizedFieldLabel(keyStrategy, missing, locale),
              }),
      });
      return;
    }
    busy.current = true;
    setPending(true);
    const previous = status?.keyId ?? null;
    try {
      const credentials = reviewsKeyCredentials(keyStrategy, values);
      await updateConnection(workspaceId, connectionId, { credentials });
      setOutcome({
        kind: "stored",
        keyId: credentials.reviews.keyId ?? null,
        previous,
      });
      // The private key leaves the browser's memory with the form.
      close();
      await load();
    } catch (cause) {
      const message = apiErrorMessage(cause, locale);
      const field = fieldOfMessage(message, keyStrategy.fields);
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

  async function remove() {
    if (busy.current) return;
    const keyId = status?.keyId ?? null;
    setOutcome(null);
    setRemoveError(null);
    const yes = await confirm.ask({
      title: t("removeTitle"),
      text: keyId ? t("removeTextKey", { keyId }) : t("removeText"),
      confirm: t("remove"),
      cancel: common("cancel"),
      destructive: true,
    });
    if (!yes) return;
    busy.current = true;
    setRemoving(true);
    try {
      await updateConnection(workspaceId, connectionId, {
        credentials: { ...REMOVE_REVIEWS_KEY },
      });
      setOutcome({ kind: "removed", keyId });
      await load();
    } catch (cause) {
      setRemoveError(apiErrorMessage(cause, locale));
    } finally {
      busy.current = false;
      setRemoving(false);
    }
  }

  const configured = status !== null && status.status !== "not_configured";
  const dirty = Object.values(values).some((value) => value !== "");
  const keysUrl = status?.keysUrl ?? guide.links[0]!.url;
  const keysLink = (
    <a href={keysUrl} target="_blank" rel="noreferrer">
      {shared("openKeys")} ↗
    </a>
  );
  const action =
    status?.status === "paused"
      ? t("uploadNew")
      : configured
        ? t("replace")
        : t("addOptional");
  const facts = status
    ? [
        {
          id: "reviews-key",
          term: t("reviewsKey"),
          value: reviewsStatusLabel(status.status, status.keyId, locale),
          ...(status.status === "paused"
            ? {
                description: [
                  status.message ?? t("pausedFallback"),
                  t("salesKeepSyncing"),
                ].join(" "),
              }
            : status.status === "unknown" && status.message
              ? { description: status.message }
              : {}),
        },
      ]
    : null;

  return (
    <Card
      id="app-store-reviews"
      title={t("title")}
      description={reviewsLead(status?.status ?? null, locale)}
      headingLevel={2}
      actions={
        status ? (
          <StatusChip tone={CHIP_TONES[status.status]}>
            {t(`chip.${status.status}`)}
          </StatusChip>
        ) : null
      }
    >
      <p className="m-0 max-w-prose text-[13px] leading-5 break-words text-ink-muted">
        {t("intro")}
      </p>

      {canUpdate && status === null && loading ? (
        <Spinner label={shared("asking")} />
      ) : null}
      {facts ? <KeyValueList items={facts} /> : null}
      {canUpdate && loadError ? (
        <LoadErrorBanner
          title={shared("loadFailed")}
          description={shared("loadFailedDescription")}
          detail={loadError}
        />
      ) : null}
      {removeError ? (
        <Banner tone="error" role="alert" title={t("removeFailed")}>
          {removeError}
        </Banner>
      ) : null}

      {outcome?.kind === "stored" ? (
        <Banner
          tone="info"
          role="status"
          title={
            outcome.keyId
              ? t("storedKey", { keyId: outcome.keyId })
              : t("stored")
          }
          action={
            outcome.previous && outcome.previous !== outcome.keyId
              ? keysLink
              : undefined
          }
        >
          {outcome.previous && outcome.previous !== outcome.keyId
            ? t("revokePrevious", { keyId: outcome.previous })
            : null}
        </Banner>
      ) : outcome?.kind === "removed" ? (
        <Banner
          tone="info"
          role="status"
          title={t("removed")}
          action={keysLink}
        >
          {outcome.keyId
            ? t("revokeRemovedKey", { keyId: outcome.keyId })
            : t("revokeRemoved")}
        </Banner>
      ) : null}

      <Actions>
        {canUpdate && (status !== null || loadError) ? (
          <Button
            variant="secondary"
            loading={loading}
            onClick={() => void load()}
          >
            {shared("checkAgain")}
          </Button>
        ) : null}
        {configured ? (
          <Button
            variant="secondary"
            loading={removing}
            onClick={() => void remove()}
          >
            {t("remove")}
          </Button>
        ) : null}
        {!canUpdate || status !== null ? (
          <Button
            ref={opener}
            variant="secondary"
            disabled={!canUpdate}
            {...(canUpdate ? {} : { disabledReason: t("askToAdd") })}
            onClick={() => {
              setOutcome(null);
              setRemoveError(null);
              setError(null);
              setOpen(true);
            }}
          >
            {action}
          </Button>
        ) : null}
      </Actions>

      <KeyFlyout
        open={open}
        title={configured ? t("replaceTitle") : t("addOptional")}
        description={t("formIntro")}
        formId={FORM_ID}
        dirty={dirty}
        pending={pending}
        submitLabel={t("checkAndStore")}
        returnFocusTo={opener}
        onClose={close}
        onSubmit={(event) => void onSubmit(event)}
      >
        <SignedKeyFields
          strategy={keyStrategy}
          values={values}
          errors={fieldErrors}
          disabled={pending}
          guideOpen
          guide={guide}
          idPrefix="reviews-"
          onChange={(key, value) => {
            setValues((current) => ({ ...current, [key]: value }));
            setFieldErrors((current) => ({ ...current, [key]: undefined }));
            setError(null);
          }}
        />
        {error ? (
          <Banner tone="error" role="alert" title={shared("nothingStored")}>
            {error}
          </Banner>
        ) : null}
      </KeyFlyout>
      {confirm.dialog}
    </Card>
  );
}
