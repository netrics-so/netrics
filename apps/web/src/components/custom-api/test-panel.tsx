"use client";

import { useId, useState, useSyncExternalStore, type ReactNode } from "react";

import type { CustomApiTestResponse } from "@netrics/contracts";
import { Actions } from "@netrics/ui/components/actions";
import { Button } from "@netrics/ui/components/button";
import { Card } from "@netrics/ui/components/card";
import { CodeBlock } from "@netrics/ui/components/code-block";
import { Spinner } from "@netrics/ui/components/spinner";
import { StatusChip } from "@netrics/ui/components/status-chip";
import { BREAKPOINTS } from "@netrics/ui/lib/breakpoints";

import { LoadErrorBanner } from "@/components/data-area/load-error-banner";
import { ApiError, apiErrorMessage } from "@/lib/api";
import { useLocale, useT } from "@/lib/i18n/client";

import { RequestLog } from "./request-log";

const PHONE = `(max-width: ${BREAKPOINTS.phone - 0.02}px)`;

/** Whether the window is a phone's (below 720 px); false on the server. */
function usePhone(): boolean {
  return useSyncExternalStore(
    (changed) => {
      if (typeof window.matchMedia !== "function") return () => {};
      const query = window.matchMedia(PHONE);
      query.addEventListener("change", changed);
      return () => query.removeEventListener("change", changed);
    },
    () =>
      typeof window.matchMedia === "function" &&
      window.matchMedia(PHONE).matches,
    () => false,
  );
}

/**
 * A part of the panel the user opens or closes (the request, the
 * response): a button that says whether it is open (`aria-expanded`) and
 * the region it controls, which scrolls its own long lines. Closed by
 * default on a phone, open from 720 px, until the user decides.
 */
function Collapsible({
  title,
  summary,
  children,
}: {
  title: string;
  /** A short line beside the title (a count, a status). */
  summary?: string;
  children: ReactNode;
}) {
  const id = useId();
  const phone = usePhone();
  const [chosen, setChosen] = useState<boolean | null>(null);
  const open = chosen ?? !phone;
  return (
    <div className="flex min-w-0 flex-col gap-2" data-slot="test-part">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <Actions>
          <Button
            variant="ghost"
            size="small"
            icon={open ? "chevron-down" : "chevron-right"}
            aria-expanded={open}
            aria-controls={id}
            onClick={() => setChosen(!open)}
          >
            {title}
          </Button>
        </Actions>
        {summary ? (
          <span className="min-w-0 text-[13px] leading-5 break-words text-ink-muted">
            {summary}
          </span>
        ) : null}
      </div>
      <div
        id={id}
        role="region"
        aria-label={title}
        hidden={!open}
        className="min-w-0"
      >
        {open ? children : null}
      </div>
    </div>
  );
}

/**
 * The test panel under steps 3 to 6 (plan Task 23): whether the last
 * test request is on its way, worked or failed (said with the shared
 * load-error pattern, in the viewer's language), whether the answer was
 * shortened, then the request log and the response as the server
 * returned them (redacted, bounded) in parts that open and close, closed
 * at first on a phone. Long lines scroll inside their own box; the panel
 * stays in the step's column.
 */
export function TestPanel({
  test,
  error,
  pending,
  missingSecrets = [],
}: {
  test: CustomApiTestResponse | null;
  /** A refused test request (rate limit, host change, expired draft). */
  error: string | null;
  pending: boolean;
  /** Labels of the secrets the draft does not hold yet. */
  missingSecrets?: readonly string[];
}) {
  const t = useT("customApi.test");
  const response = useT("customApi.response");
  const log = useT("customApi.log");
  const locale = useLocale();
  const failure =
    test && !test.ok && test.error
      ? test.error.code === "custom_api_secret_missing" && missingSecrets.length
        ? t("missing", {
            names: new Intl.ListFormat(locale, {
              type: "conjunction",
            }).format(missingSecrets),
          })
        : apiErrorMessage(new ApiError(200, test.error.code), locale)
      : null;
  const body = test?.response?.body;
  return (
    <Card
      title={t("title")}
      headingLevel={2}
      data-testid="custom-api-test-panel"
    >
      <div className="flex min-w-0 flex-col gap-3">
        {/* The one live region: how the test went, mounted before its
            words change so they are read out; the request log and the
            response below are not in it (a long body is never read out
            on its own). */}
        <div
          role="status"
          data-slot="test-status"
          className="flex min-w-0 flex-col gap-3"
        >
          {pending ? (
            <p className="m-0 flex items-center gap-2 text-sm leading-5 text-ink-muted">
              <span aria-hidden="true" className="flex">
                <Spinner label={t("running")} />
              </span>
              {t("running")}
            </p>
          ) : null}
          {!pending && !test && !error ? (
            <p className="m-0 text-sm leading-5 text-ink-muted">{t("none")}</p>
          ) : null}
          {error ? (
            <LoadErrorBanner
              title={t("refused")}
              description={t("refusedHelp")}
              detail={{ text: error, english: false }}
            />
          ) : null}
          {test && !error ? (
            test.ok ? (
              <p className="m-0 flex flex-wrap items-center gap-2 text-sm leading-5 text-ink">
                <StatusChip tone="ok">{t("passed")}</StatusChip>
                <span>
                  {t("ok")}
                  {test.response
                    ? ` · ${t("status", { status: test.response.status })}`
                    : ""}
                </span>
              </p>
            ) : (
              <LoadErrorBanner
                title={t("failed")}
                description={t("failedHelp")}
                detail={failure ? { text: failure, english: false } : null}
              />
            )
          ) : null}
        </div>
        {test?.truncated ? (
          <p className="m-0 text-[13px] leading-5 text-ink-muted">
            {response("truncated")}
          </p>
        ) : null}
        {test?.window ? (
          <p className="m-0 text-[13px] leading-5 break-words text-ink-muted">
            {t("window", { start: test.window.start, end: test.window.end })}
          </p>
        ) : null}
        {test && test.log.length ? (
          <Collapsible
            title={log("title")}
            summary={t("requestCount", { count: test.log.length })}
          >
            <RequestLog log={test.log} titled={false} />
          </Collapsible>
        ) : null}
        {test?.response && body !== undefined ? (
          <Collapsible
            title={t("response")}
            summary={t("responseSummary", {
              status: test.response.status,
              kb: new Intl.NumberFormat(locale, {
                maximumFractionDigits: 1,
              }).format(test.response.bytes / 1024),
            })}
          >
            <CodeBlock
              label={t("responseLabel")}
              maxHeight="small"
              code={JSON.stringify(body, null, 2)}
              copyLabel={t("copy")}
              copiedLabel={t("copied")}
              copyFailedLabel={t("copyFailed")}
            />
          </Collapsible>
        ) : null}
      </div>
    </Card>
  );
}
