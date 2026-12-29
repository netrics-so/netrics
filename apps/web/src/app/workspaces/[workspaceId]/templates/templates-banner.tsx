"use client";

import Link from "next/link";
import { useTransition } from "react";

import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { TextLink } from "@netrics/ui/components/text-link";

import { useRouteRefresh } from "@/components/page/use-route-refresh";
import { useLocale, useT } from "@/lib/i18n/client";

import type { InstallRow } from "./install-rows";
import { attentionRows } from "./installs-table";

/*
 * The Templates index's one Banner (packages/ui: at most one per page),
 * under its header:
 *
 * - The installs that need the person first (interim until the DataTable
 *   has a visible row action, #1307): one install named with its action
 *   as a button; several counted, each a link of its own, so no install
 *   is favoured and the page shows one notice, not a stack.
 * - What could not be read (the sources, one or both install lists):
 *   one info Banner naming each part, with Try again; under the
 *   attention Banner one quiet line, announced when it appears.
 */
export function TemplatesBanner({
  rows,
  can,
  unread,
  sourcesUnread,
}: {
  rows: readonly InstallRow[];
  can: { update: boolean };
  /** The install lists that could not be read. */
  unread: readonly ("stores" | "developer")[];
  /** The workspace's sources could not be read. */
  sourcesUnread: boolean;
}) {
  const t = useT("templatesPage");
  const updatesT = useT("storeUpdate");
  const locale = useLocale();
  const refreshRoute = useRouteRefresh();
  const [retrying, startRetry] = useTransition();
  const attention = attentionRows(rows, can);
  const updateLabel = (row: InstallRow) =>
    updatesT(`actions.${row.updateAction ?? "review"}`);
  const namedLabel = (row: InstallRow) =>
    t("attention.actionLabel", { action: updateLabel(row), name: row.name });

  const parts = [
    ...(sourcesUnread ? [t("unread.sources")] : []),
    ...unread.map((template) => t(`unread.${template}`)),
  ];
  const listed = new Intl.ListFormat(locale, { type: "conjunction" }).format(
    parts,
  );
  // The parts start the sentence.
  const what = listed.charAt(0).toLocaleUpperCase(locale) + listed.slice(1);

  if (attention.length)
    return (
      <>
        {attention.length === 1 ? (
          <Banner
            tone="warning"
            title={t(
              attention[0]!.updateAction === "continue"
                ? "attention.progress"
                : "attention.update",
              { name: attention[0]!.name },
            )}
            data-testid="install-attention"
            action={
              <Button variant="secondary" size="small" icon="refresh" asChild>
                <Link
                  href={attention[0]!.updateHref!}
                  aria-label={namedLabel(attention[0]!)}
                >
                  {updateLabel(attention[0]!)}
                </Link>
              </Button>
            }
          />
        ) : (
          <Banner
            tone="warning"
            title={t("attention.several", { count: attention.length })}
            data-testid="install-attention"
          >
            <ul className="m-0 mt-1 flex list-none flex-col gap-1 p-0">
              {attention.map((row) => (
                <li key={row.requestId}>
                  <TextLink asChild>
                    <Link href={row.updateHref!}>{namedLabel(row)}</Link>
                  </TextLink>
                </li>
              ))}
            </ul>
          </Banner>
        )}
        {parts.length ? (
          <p
            role="status"
            className="m-0 text-[13px] leading-5 text-ink-muted"
            data-testid="templates-unread-line"
          >
            {t("unread.line", { parts: what })}
          </p>
        ) : null}
      </>
    );
  if (!parts.length) return null;
  return (
    <Banner
      tone="info"
      title={t("unread.title")}
      data-testid="templates-unread"
      action={
        <Button
          variant="secondary"
          size="small"
          icon="refresh"
          loading={retrying}
          onClick={() => startRetry(() => refreshRoute())}
        >
          {t("retry")}
        </Button>
      }
    >
      {t("unread.text", { parts: what })}
    </Banner>
  );
}
