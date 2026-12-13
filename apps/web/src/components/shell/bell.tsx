"use client";

import Link from "next/link";
import { useState } from "react";

import { Icon } from "@netrics/ui/components/icon";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@netrics/ui/components/popover";
import {
  PopoverGroup,
  PopoverItem,
  PopoverSeparator,
} from "@netrics/ui/components/popover-list";
import {
  StatusChip,
  type StatusTone,
} from "@netrics/ui/components/status-chip";

import { workspacePath, type FailingSource } from "@/lib/app-nav";
import { useT } from "@/lib/i18n/client";

import { AttentionDot } from "./attention-dot";
import { ROUND_BUTTON } from "./round-button";

/*
 * The bell in the top bar (spec "Bell"). The activity feed it will open
 * one day is its own project; until then it lists only the sources that
 * need attention (failingSources, the rule of Sync health's badge), each
 * linking to its page, and says so in its heading. A dot shows while
 * there is at least one; the bell's name says how many.
 */

export interface BellProps {
  failing: readonly FailingSource[];
  workspaceId: string;
}

/** Setup and reconnecting are for the user to finish; the rest failed. */
const TONES: Record<FailingSource["health"], StatusTone> = {
  setup: "warning",
  needs_reauthorization: "warning",
  auth_failed: "error",
  outage: "error",
  sync_failed: "warning",
  ok: "neutral",
  pending: "neutral",
};

export function Bell({ failing, workspaceId }: BellProps) {
  const t = useT("shell");
  const states = useT("health.states");
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const count = failing.length;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        data-testid="bell"
        aria-label={
          count > 0
            ? t("bell.labelAttention", {
                attention: t("attention", { count }),
              })
            : t("bell.label")
        }
        className={ROUND_BUTTON}
      >
        <Icon name="bell" size={18} />
        {count > 0 ? (
          <AttentionDot
            data-testid="bell-dot"
            ring="surface"
            className="top-2.5 right-2.75 max-phone:top-2.75 max-phone:right-3"
          />
        ) : null}
      </PopoverTrigger>
      <PopoverContent
        side="bottom"
        align="end"
        aria-label={t("bell.title")}
        data-testid="bell-popover"
        className="w-[min(20rem,var(--available-width))] gap-0 p-1.5"
      >
        <h2 className="m-0 px-2.5 pt-1.5 pb-2 text-sm leading-5 font-semibold break-words">
          {t("bell.title")}
        </h2>
        {count === 0 ? (
          <p className="m-0 flex items-center gap-2.5 px-2.5 pb-2.5 text-ink-muted">
            <Icon name="check" size={16} className="text-ok" />
            <span className="min-w-0 break-words">{t("bell.none")}</span>
          </p>
        ) : (
          <PopoverGroup>
            {failing.map((source) => (
              <PopoverItem
                key={source.id}
                render={
                  <Link
                    href={workspacePath(
                      workspaceId,
                      `connections/${source.id}${source.health === "setup" ? "?tab=settings#finish-setup" : ""}`,
                    )}
                  />
                }
                onClick={close}
              >
                <span className="flex flex-col items-start gap-1 py-0.5">
                  <span className="font-medium">{source.name}</span>
                  <StatusChip tone={TONES[source.health]}>
                    {source.health === "setup"
                      ? t("bell.setup")
                      : states(source.health)}
                  </StatusChip>
                </span>
              </PopoverItem>
            ))}
          </PopoverGroup>
        )}
        <PopoverSeparator />
        <PopoverItem
          icon="activity"
          render={<Link href={workspacePath(workspaceId, "sync")} />}
          onClick={close}
        >
          {t("bell.syncHealth")}
        </PopoverItem>
      </PopoverContent>
    </Popover>
  );
}
