"use client";

import { useEffect, useRef, type ReactNode } from "react";

import type {
  CustomApiDraftDefinition,
  CustomApiPagination,
} from "@netrics/contracts";
import { Card } from "@netrics/ui/components/card";
import { Checkbox } from "@netrics/ui/components/checkbox";
import { CodeBlock } from "@netrics/ui/components/code-block";

import { useConfirmation } from "@/components/confirm-dialog";
import {
  bodyPageWrites,
  firstPageBody,
  urlPageParams,
  type ReadOnlyRequest,
} from "@/lib/custom-api-builder";
import { useT } from "@/lib/i18n/client";

type Request = CustomApiDraftDefinition["stream"]["request"];

/** A titled list of lines in the preview. */
function Lines({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <p className="m-0 text-[13px] leading-5 font-[560] text-ink">{title}</p>
      <ul className="m-0 flex min-w-0 list-disc flex-col gap-0.5 ps-5 text-[13px] leading-5 break-words text-ink-muted">
        {children}
      </ul>
    </div>
  );
}

/** A request's template in the preview: monospace, broken anywhere. */
function Code({ children }: { children: ReactNode }) {
  return (
    <code className="font-mono text-[13px] break-all text-ink">{children}</code>
  );
}

/**
 * The exact request a read-only confirmation is about (ADR 0030 §2): the
 * method and the address at each base URL, the query parameters and
 * header templates, the page values set as URL parameters or written
 * into the body (first and later requests), and the body template.
 * Templates only: never a value or a secret. Built on @netrics/ui (plan
 * Task 22): the address and the body are code blocks that scroll inside
 * themselves, so a long one never widens what holds it.
 */
export function RequestPreview({
  request,
  baseUrls,
  pagination,
}: {
  request: Request;
  baseUrls: readonly string[];
  pagination?: CustomApiPagination;
}) {
  const t = useT("customApi.test.readOnly");
  const login = useT("customApi.login");
  const method: string = request.method ?? "GET";
  // The body as the first request sends it: page values written over the
  // template (ADR 0030 §3), so the author confirms what is actually sent.
  const writes =
    request.body?.kind === "json" ? bodyPageWrites(pagination) : [];
  const body =
    request.body?.kind === "json"
      ? (firstPageBody(request.body, pagination) ?? request.body.value)
      : null;
  const limit = pagination?.type === "offset" ? pagination.limit : 0;
  // Page values the paginator adds to the URL (#887): not in request.query.
  const urlParams = urlPageParams(pagination);
  const query = Object.entries(request.query ?? {});
  const headers = Object.entries(request.headers ?? {});
  const copy = {
    copyLabel: login("copy"),
    copiedLabel: login("copied"),
    copyFailedLabel: login("copyFailed"),
  };
  return (
    <div
      className="flex min-w-0 flex-col gap-3"
      data-slot="custom-api-request-preview"
    >
      <CodeBlock
        label={t("request")}
        code={(baseUrls.length ? baseUrls : [""])
          .map((baseUrl) => `${method} ${baseUrl}${request.path}`)
          .join("\n")}
        maxHeight="small"
        {...copy}
      />
      {query.length ? (
        <Lines title={t("query")}>
          {query.map(([name, value]) => (
            <li key={name}>
              <Code>
                {name}={value}
              </Code>
            </li>
          ))}
        </Lines>
      ) : null}
      {headers.length ? (
        <Lines title={t("headers")}>
          {headers.map(([name, value]) => (
            <li key={name}>
              <Code>
                {name}: {value}
              </Code>
            </li>
          ))}
        </Lines>
      ) : null}
      {urlParams.length ? (
        <Lines title={t("firstUrl")}>
          {urlParams.map(({ param, first }) => (
            <li key={param}>
              {first === null ? (
                t("urlOmitted", { param })
              ) : (
                <Code>
                  {param}={first}
                </Code>
              )}
            </li>
          ))}
        </Lines>
      ) : null}
      {body !== null ? (
        <CodeBlock
          label={writes.length ? t("firstRequest") : t("body")}
          code={JSON.stringify(body, null, 2)}
          maxHeight="small"
          {...copy}
        />
      ) : null}
      {writes
        .filter((write) => write.value === "cursor")
        .map((write) => (
          <p
            key={`first-${write.path}`}
            className="m-0 text-[13px] leading-5 break-words text-ink-muted"
          >
            {t(write.first === "omit" ? "cursorOmitted" : "cursorNull", {
              path: write.path,
            })}
          </p>
        ))}
      {writes.length || urlParams.length ? (
        <Lines title={t("laterRequests")}>
          {urlParams.map(({ param, value, first }) => (
            <li key={`url-${param}`}>
              {value === "cursor"
                ? t("laterUrlCursor", { param })
                : value === "offset"
                  ? t("laterUrlOffset", { param })
                  : value === "number"
                    ? t("laterUrlNumber", { param })
                    : t("laterUrlFixed", { param, value: first ?? "" })}
            </li>
          ))}
          {writes.map((write) => (
            <li key={write.path}>
              {write.value === "cursor"
                ? t("laterCursor", { path: write.path })
                : write.value === "offset"
                  ? t("laterOffset", { path: write.path })
                  : t("laterLimit", { path: write.path, limit })}
            </li>
          ))}
        </Lines>
      ) : null}
    </div>
  );
}

/**
 * The server's read-only challenge for a JSON-body POST test (ADR 0030
 * §2), asked through the app's confirmation (useConfirmation, plan Task
 * 22) when it mounts: the exact request, and "this request only reads
 * data" to tick before "Send the test". Confirming resends the test with
 * the server's hash of exactly this request; Cancel (or Escape) sends
 * nothing. The builder mounts it per challenge and drops it as soon as
 * the request changes. While `pending` (a test still runs) it waits.
 */
export function ReadOnlyConfirm({
  request,
  baseUrl,
  pagination,
  pending,
  onConfirm,
  onCancel,
}: {
  request: Request;
  /** The test environment's base URL. */
  baseUrl?: string;
  pagination?: CustomApiPagination;
  pending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const t = useT("customApi.test.readOnly");
  const { ask, dialog } = useConfirmation();
  // The answer goes to the handlers of the latest render.
  const answer = useRef({ onConfirm, onCancel });
  answer.current = { onConfirm, onCancel };
  // Asked once per mount (the builder keys it by its challenge).
  const asked = useRef(false);
  useEffect(() => {
    if (pending || asked.current) return;
    asked.current = true;
    let live = true;
    void ask({
      title: t("title"),
      text: t("help"),
      details: (
        <RequestPreview
          request={request}
          baseUrls={baseUrl ? [baseUrl] : []}
          {...(pagination ? { pagination } : {})}
        />
      ),
      acknowledge: t("confirm"),
      confirm: t("send"),
      cancel: t("cancel"),
    }).then((confirmed) => {
      if (!live) return;
      if (confirmed) answer.current.onConfirm();
      else answer.current.onCancel();
    });
    return () => {
      // Unmounted (or React's development remount): this question's
      // answer no longer counts; a remount asks again.
      live = false;
      asked.current = false;
    };
    // Asked with the request it was mounted for.
  }, [pending]);
  return dialog;
}

/**
 * The save-time confirmation (ADR 0030 §2): every JSON-body POST stream of
 * the version being saved, with the exact request it saves and "this
 * request only reads data". The version carries the confirmation only
 * for a request confirmed as it is; any change to it asks again.
 */
export function ReadOnlySave({
  requests,
  baseUrls,
  onConfirm,
}: {
  requests: readonly ReadOnlyRequest[];
  baseUrls: readonly string[];
  onConfirm: (streamKey: string, confirmed: boolean) => void;
}) {
  const t = useT("customApi.review.readOnly");
  if (requests.length === 0) return null;
  return (
    <Card
      title={t("title")}
      description={t("help")}
      data-testid="custom-api-read-only-save"
    >
      {requests.map(({ stream, confirmed }) => (
        <div
          key={stream.key}
          className="flex min-w-0 flex-col gap-3"
          data-testid={`custom-api-read-only-save-${stream.key}`}
        >
          <p className="m-0 text-sm font-semibold break-words text-ink">
            {stream.name}
          </p>
          <RequestPreview
            request={stream.request}
            baseUrls={baseUrls}
            pagination={stream.pagination}
          />
          <Checkbox
            id={`custom-api-read-only-save-${stream.key}`}
            label={t("confirm", { name: stream.name })}
            checked={confirmed}
            onCheckedChange={(checked) => onConfirm(stream.key, checked)}
          />
        </div>
      ))}
    </Card>
  );
}
