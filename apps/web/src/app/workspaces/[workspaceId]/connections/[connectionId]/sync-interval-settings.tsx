"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";

import type { ConnectionSyncInterval } from "@netrics/contracts";
import { Actions } from "@netrics/ui/components/actions";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";
import { Select } from "@netrics/ui/components/select";

// The legacy select stays for the custom API connect form (Finding 8);
// its rules (presets, custom minutes, bounds) are shared from there.
import {
  durationLabel,
  resolveSyncInterval,
  syncIntervalChoiceOf,
  syncIntervalPresets,
  type SyncIntervalChoice,
} from "@/components/sync-interval-select";
import { apiErrorMessage, updateConnection } from "@/lib/api";
import { useLocale, useT } from "@/lib/i18n/client";
import { useLeaveGuard } from "@/lib/leave-guard";
import { useNotify } from "@/lib/notify/notify-provider";
import { nextSyncLabel } from "@/lib/sync-schedule";

/** The presets, and an interval of the connection's own that is none of them. */
function presetsWith(
  limits: ConnectionSyncInterval,
  choice: SyncIntervalChoice,
): number[] {
  const presets = syncIntervalPresets(limits);
  if (choice.kind !== "preset" || presets.includes(choice.seconds))
    return presets;
  return [...presets, choice.seconds].sort((a, b) => a - b);
}

const valueOf = (choice: SyncIntervalChoice) =>
  choice.kind === "preset" ? String(choice.seconds) : choice.kind;

/** The form's starting choice: a newer minimum moves a chosen interval up. */
function initialChoice(syncInterval: ConnectionSyncInterval) {
  return syncIntervalChoiceOf(
    syncInterval.chosenSeconds === null
      ? null
      : Math.max(syncInterval.chosenSeconds, syncInterval.minSeconds),
    syncInterval,
  );
}

/**
 * A connection's sync interval (#962) on the Sync tab's schedule (plan
 * Task 14): the default, a preset or custom minutes, within the
 * connector's and the instance's bounds, built from @netrics/ui's Select.
 * Saving moves the next sync with it (the server decides when) and says
 * so through useNotify; minutes outside the bounds are refused before
 * anything is sent, under the field. A failed save keeps the choice; a
 * double click saves once. A choice not saved asks before the page is
 * left (a tab link, the palette, Back). With `disabledReason` (a viewer, a setup not
 * finished) the choice shows read-only with the reason under it.
 */
export function SyncIntervalSettings({
  workspaceId,
  connectionId,
  syncInterval,
  disabledReason = null,
}: {
  workspaceId: string;
  connectionId: string;
  syncInterval: ConnectionSyncInterval;
  disabledReason?: string | null;
}) {
  const t = useT("connections.syncInterval");
  const locale = useLocale();
  const router = useRouter();
  const notify = useNotify();
  const [choice, setChoice] = useState<SyncIntervalChoice>(() =>
    initialChoice(syncInterval),
  );
  // What is saved: a choice that differs is unsaved work, and leaving
  // asks first (lib/leave-guard).
  const [saved, setSaved] = useState<SyncIntervalChoice>(() =>
    initialChoice(syncInterval),
  );
  const common = useT("common");
  const leaveDialog = useLeaveGuard(
    JSON.stringify(choice) !== JSON.stringify(saved),
    common("leaveUnsaved"),
  );
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const busy = useRef(false);
  const label = (seconds: number) => durationLabel(seconds, locale);
  const bounds = t("bounds", {
    min: label(syncInterval.minSeconds),
    max: label(syncInterval.maxSeconds),
  });
  const blocked = disabledReason !== null;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (blocked || busy.current) return;
    setProblem(null);
    const resolved = resolveSyncInterval(choice, syncInterval);
    if (!resolved.ok) {
      setProblem(
        t(resolved.problem, {
          min: label(syncInterval.minSeconds),
          max: label(syncInterval.maxSeconds),
        }),
      );
      return;
    }
    busy.current = true;
    setPending(true);
    try {
      const { connection } = await updateConnection(workspaceId, connectionId, {
        syncIntervalSeconds: resolved.seconds,
      });
      const now = syncIntervalChoiceOf(
        connection.syncInterval?.chosenSeconds ?? resolved.seconds,
        connection.syncInterval ?? syncInterval,
      );
      setChoice(now);
      setSaved(now);
      notify({
        kind: "success",
        title: t("saved", { next: nextSyncLabel(connection.state, locale) }),
      });
      router.refresh();
    } catch (cause) {
      notify({ kind: "error", title: apiErrorMessage(cause, locale) });
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  const options = [
    {
      value: "default",
      label: t("defaultOption", {
        interval: label(syncInterval.defaultSeconds),
      }),
    },
    ...presetsWith(syncInterval, choice).map((seconds) => ({
      value: String(seconds),
      label: label(seconds),
    })),
    { value: "custom", label: t("customOption") },
  ];

  return (
    <form
      className="flex min-w-0 max-w-180 flex-col gap-4"
      onSubmit={onSubmit}
      // The bounds are checked here, with the reason in the viewer's language.
      noValidate
      aria-label={t("title")}
    >
      {syncInterval.belowMinimum && syncInterval.chosenSeconds !== null ? (
        <Banner
          tone="warning"
          role="note"
          title={t("belowMinimum", {
            chosen: label(syncInterval.chosenSeconds),
            min: label(syncInterval.minSeconds),
          })}
        />
      ) : null}
      <div className="grid min-w-0 gap-3 phone:grid-cols-2">
        <Field
          label={t("label")}
          description={disabledReason ?? bounds}
          {...(problem !== null && choice.kind !== "custom"
            ? { error: problem }
            : {})}
        >
          <Select
            id="sync-interval-choice"
            options={options}
            value={valueOf(choice)}
            readOnly={blocked}
            disabled={pending}
            onValueChange={(value) => {
              setProblem(null);
              if (value === "default") setChoice({ kind: "default" });
              else if (value === "custom")
                setChoice({
                  kind: "custom",
                  minutes:
                    choice.kind === "custom"
                      ? choice.minutes
                      : String(
                          Math.ceil(
                            (choice.kind === "preset"
                              ? choice.seconds
                              : syncInterval.defaultSeconds) / 60,
                          ),
                        ),
                });
              else setChoice({ kind: "preset", seconds: Number(value) });
            }}
          />
        </Field>
        {choice.kind === "custom" ? (
          <Field
            label={t("minutes")}
            description={bounds}
            {...(problem !== null ? { error: problem } : {})}
          >
            <Input
              id="sync-interval-choice-minutes"
              type="number"
              inputMode="numeric"
              min={Math.ceil(syncInterval.minSeconds / 60)}
              max={Math.floor(syncInterval.maxSeconds / 60)}
              step={1}
              value={choice.minutes}
              readOnly={blocked}
              disabled={pending}
              onChange={(event) => {
                setProblem(null);
                setChoice({ kind: "custom", minutes: event.target.value });
              }}
            />
          </Field>
        ) : null}
      </div>
      <Actions>
        <Button
          type="submit"
          loading={pending}
          disabled={blocked}
          {...(blocked ? { disabledReason } : {})}
        >
          {t("save")}
        </Button>
      </Actions>
      {leaveDialog}
    </form>
  );
}
