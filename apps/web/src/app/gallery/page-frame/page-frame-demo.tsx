"use client";

import { Button } from "@netrics/ui/components/button";
import { Icon } from "@netrics/ui/components/icon";
import { Page } from "@netrics/ui/components/page";
import {
  Breadcrumb,
  PageAction,
  PageHeader,
} from "@netrics/ui/components/page-header";
import { Section } from "@netrics/ui/components/section";
import { StatTile } from "@netrics/ui/components/stat-tile";
import { StatusChip } from "@netrics/ui/components/status-chip";
import Link from "next/link";
import { useState } from "react";

import { useT } from "@/lib/i18n/client";

/** Enough rows that the page scrolls well past its title on any screen. */
const ROWS = Array.from({ length: 24 }, (_, index) => index + 1);

/**
 * A long page in the frame, as later pages are built: breadcrumb, title,
 * meta, secondary actions and a primary one, then sections. The actions
 * write what they did into the notes, so a journey can tell they ran.
 * `detail`: the head of a detail page instead, with an icon before the
 * title, a status after it and menu actions in the overflow menu at every
 * size (a link, and one disabled with a reason).
 */
export function PageFrameDemo({
  longTitle,
  detail = false,
}: {
  longTitle: boolean;
  detail?: boolean;
}) {
  const t = useT("gallery.pageFrame");
  const [last, setLast] = useState<string | null>(null);
  const run = (label: string) => () => setLast(label);

  return (
    <Page>
      <PageHeader
        breadcrumb={
          <Breadcrumb
            label={t("breadcrumbLabel")}
            items={[
              <Link key="gallery" href="/gallery">
                {t("crumbGallery")}
              </Link>,
              t("crumbData"),
            ]}
          />
        }
        icon={
          detail ? (
            <span className="grid size-10 place-items-center rounded-control bg-fill text-ink-muted">
              <Icon name="database" size={20} />
            </span>
          ) : undefined
        }
        title={longTitle ? t("longTitle") : t("title")}
        status={
          detail ? <StatusChip tone="ok">{t("healthy")}</StatusChip> : undefined
        }
        description={t("meta")}
        actions={
          <>
            <PageAction
              icon="refresh"
              onClick={run(t("syncAll"))}
              data-testid="page-frame-sync"
            >
              {t("syncAll")}
            </PageAction>
            <PageAction
              icon="copy"
              onClick={run(t("export"))}
              data-testid="page-frame-export"
            >
              {t("export")}
            </PageAction>
            <PageAction icon="activity" onClick={run(t("history"))}>
              {t("history")}
            </PageAction>
          </>
        }
        menuActions={
          detail ? (
            <>
              <PageAction
                icon="external-link"
                render={<Link href="/gallery" />}
                data-testid="page-frame-gallery-link"
              >
                {t("openGallery")}
              </PageAction>
              {/* A destructive action: the danger tone (packages/ui
                  PageAction tone). */}
              <PageAction
                icon="trash"
                tone="danger"
                onClick={run(t("remove"))}
                disabled
                disabledReason={t("removeReason")}
              >
                {t("remove")}
              </PageAction>
            </>
          ) : undefined
        }
        moreLabel={t("moreActions")}
        primaryAction={
          <Button icon="plus" onClick={run(t("addSource"))}>
            {t("addSource")}
          </Button>
        }
      />
      <Section title={t("statsTitle")} description={t("statsDescription")}>
        <div className="grid grid-cols-1 gap-3 phone:grid-cols-3">
          <StatTile label={t("sources")} value={t("sourcesValue")} />
          <StatTile label={t("healthy")} value={t("healthyValue")} />
          <StatTile
            label={t("failing")}
            value={t("failingValue")}
            trend={<StatusChip tone="error">{t("failing")}</StatusChip>}
          />
        </div>
      </Section>
      <Section title={t("listTitle")} description={t("listDescription")}>
        <ul className="m-0 flex list-none flex-col rounded-card p-1 ring-1 ring-line">
          {ROWS.map((number) => (
            <li key={number}>
              {/* Each row links to itself: anchor targets in the frame. */}
              <a
                id={`page-frame-row-${number}`}
                href={`#page-frame-row-${number}`}
                className="flex items-center justify-between gap-3 rounded-control px-3 py-2.5 text-ink no-underline outline-none transition-colors duration-fast ease-standard hover:bg-fill focus-visible:focus-ring"
              >
                <span className="min-w-0 truncate font-medium">
                  {t("row", { number })}
                </span>
                <span className="shrink-0 text-[13px] text-ink-muted">
                  {t("rowNote", { minutes: number * 3 })}
                </span>
              </a>
            </li>
          ))}
        </ul>
      </Section>
      <Section title={t("notesTitle")}>
        <p className="m-0 max-w-prose text-ink-muted">{t("notes")}</p>
        <p
          className="m-0 font-medium"
          data-testid="page-frame-log"
          aria-live="polite"
        >
          {last ? t("lastAction", { action: last }) : t("noAction")}
        </p>
      </Section>
    </Page>
  );
}
