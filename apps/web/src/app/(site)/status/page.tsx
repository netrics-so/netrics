import type { Metadata } from "next";

import { Banner } from "@netrics/ui/components/banner";
import { Card } from "@netrics/ui/components/card";
import { KeyValueList } from "@netrics/ui/components/key-value-list";
import { Page } from "@netrics/ui/components/page";
import { PageHeader } from "@netrics/ui/components/page-header";
import {
  StatusChip,
  type StatusTone,
} from "@netrics/ui/components/status-chip";

import { fetchApiHealth, type ApiHealth } from "@/lib/api";
import { buildInfo } from "@/lib/build-info";
import { getT } from "@/lib/i18n/server";

import { CheckAgain } from "./check-again";
import { RenderedAt } from "./rendered-at";

// Health is read on every request: never a cached page, never stale.
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("shell.status");
  return { title: `${t("title")} · netrics` };
}

/** The words of the Service card's chips (`shell.status.chips`). */
type Chip =
  "live" | "unreachable" | "ready" | "notReady" | "up" | "down" | "unknown";

/** A row's state: the chip's tone and word. */
type RowState = { tone: StatusTone; chip: Chip };

const UNKNOWN: RowState = { tone: "neutral", chip: "unknown" };

/** The three rows of the Service card, from what the API answered. */
function serviceStates(health: ApiHealth): {
  api: RowState;
  ready: RowState;
  database: RowState;
} {
  return {
    api: health.live
      ? { tone: "ok", chip: "live" }
      : { tone: "error", chip: "unreachable" },
    ready: health.ready
      ? health.ready.status === "ready"
        ? { tone: "ok", chip: "ready" }
        : { tone: "error", chip: "notReady" }
      : UNKNOWN,
    database: health.ready
      ? health.ready.database === "up"
        ? { tone: "ok", chip: "up" }
        : { tone: "error", chip: "down" }
      : UNKNOWN,
  };
}

/**
 * The public status page (spec "Status", owner decision 6: unchanged in
 * what it says): is the service up, and which version runs, for anyone,
 * signed in or not. It is what people open when something is down, so it
 * renders whatever the API answers, or without an answer at all.
 *
 * - `PageHeader` "Status", "Checked at {time}" in the viewer's zone
 *   (RenderedAt), "Check again" (CheckAgain: `router.refresh()`).
 * - One `Banner` when the API cannot be reached, with the reason.
 * - `Card` "Service": API, Ready, Database as StatusChips.
 * - `Card` "Versions": the web app's and the API's version and commit,
 *   the commit in the mono face.
 */
export default async function StatusPage() {
  const [health, t] = await Promise.all([
    fetchApiHealth(),
    getT("shell.status"),
  ]);
  const states = serviceStates(health);
  const chip = ({ tone, chip }: RowState) => (
    <StatusChip tone={tone}>{t(`chips.${chip}`)}</StatusChip>
  );
  const version = (value: { version: string; commit: string } | null) =>
    value ? (
      <>
        {value.version} (<code className="font-mono">{value.commit}</code>)
      </>
    ) : (
      t("chips.unknown")
    );

  return (
    <Page>
      <PageHeader
        title={t("title")}
        description={<RenderedAt at={new Date().toISOString()} />}
        primaryAction={<CheckAgain />}
      />
      {/* Page sizes its children; the 720 px column of facts outside a
          workspace is the one inside. */}
      <div>
        <div className="flex max-w-180 min-w-0 flex-col gap-6">
          {health.error ? (
            <Banner tone="error" title={t("unreachableTitle")}>
              {t("unreachableReason", { error: health.error })}
            </Banner>
          ) : null}
          <Card title={t("service")} headingLevel={2}>
            <KeyValueList
              data-testid="status-service"
              items={[
                { id: "api", term: t("api"), value: chip(states.api) },
                { id: "ready", term: t("ready"), value: chip(states.ready) },
                {
                  id: "database",
                  term: t("database"),
                  value: chip(states.database),
                },
              ]}
            />
          </Card>
          <Card title={t("versions")} headingLevel={2}>
            <KeyValueList
              data-testid="status-versions"
              items={[
                { id: "web", term: t("web"), value: version(buildInfo()) },
                { id: "api", term: t("api"), value: version(health.live) },
              ]}
            />
          </Card>
        </div>
      </div>
    </Page>
  );
}
