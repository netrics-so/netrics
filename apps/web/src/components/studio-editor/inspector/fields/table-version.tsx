"use client";

import { Button } from "@netrics/ui/components/button";
import { Field } from "@netrics/ui/components/field";
import { Select } from "@netrics/ui/components/select";

import { useLocale, useT } from "@/lib/i18n/client";
import type { PreparationVersion } from "@/lib/use-preparation-versions";
import { useViewerTimeZone } from "@/lib/viewer-time-zone";

/*
 * The version of a preparation output a table-bound widget reads (#947).
 */

/** "Follow latest" as a Select value (never ""). */
const LATEST = ":latest";

/**
 * A preparation output's version (#947, owner decision): the latest
 * published, which a widget follows by default, or one pinned version.
 * Only versions whose outputs include this output are offered; a saved
 * pin to one without it stays listed, marked, so it can be repaired.
 */
export function TableVersionField({
  latest,
  output,
  pinned,
  versions,
  failed = false,
  hasMore = false,
  onLoadMore,
  onChange,
}: {
  /** The latest published version that lists the output, if it does. */
  latest: number | undefined;
  /** The output node the widget reads (`prepared:<id>:<output>`). */
  output: string;
  pinned: number | undefined;
  /** Published versions, newest first; null while loading. */
  versions:
    | readonly Pick<PreparationVersion, "version" | "createdAt" | "outputs">[]
    | null;
  failed?: boolean;
  /** Whether older versions can be loaded (`nextBeforeVersion`). */
  hasMore?: boolean;
  onLoadMore?: () => void;
  onChange: (version: number | undefined) => void;
}) {
  const t = useT("data.dashboard"),
    lists = useT("studio.lists"),
    locale = useLocale(),
    zone = useViewerTimeZone();
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: zone,
  });
  const hasOutput = (entry: { outputs?: Record<string, unknown> }) =>
    !entry.outputs || Object.hasOwn(entry.outputs, output);
  const offered = (versions ?? []).filter(hasOutput);
  const saved =
    pinned === undefined
      ? undefined
      : (versions?.find((entry) => entry.version === pinned) ?? null);
  // A saved pin whose version lacks the output, or is not published.
  const invalid =
    pinned !== undefined &&
    ((saved !== null && saved !== undefined && !hasOutput(saved)) ||
      (saved === null && versions !== null && !hasMore && !failed));
  const listed: { version: number; createdAt: string; invalid?: boolean }[] = [
    ...offered,
  ];
  if (pinned !== undefined && !offered.some((v) => v.version === pinned))
    listed.push({
      version: pinned,
      createdAt: saved?.createdAt ?? "",
      invalid,
    });
  listed.sort((a, b) => b.version - a.version);
  return (
    <Field
      label={t("table.version")}
      // Said in the field's line, not by the Select's `loadError`, which
      // would take away "Follow latest" and the pinned version meanwhile.
      description={failed ? lists("versions.failed") : t("table.versionHelp")}
      {...(hasMore && onLoadMore
        ? {
            actions: (
              <Button size="small" variant="ghost" onClick={onLoadMore}>
                {t("table.olderVersions")}
              </Button>
            ),
            actionsAfterControl: true,
          }
        : {})}
    >
      <Select
        value={pinned === undefined ? LATEST : String(pinned)}
        aria-invalid={invalid || undefined}
        options={[
          {
            value: LATEST,
            disabled: latest === undefined,
            label:
              latest === undefined
                ? t("table.followLatestUnavailable")
                : t("table.followLatest", { version: latest }),
          },
          ...listed.map((entry) => ({
            value: String(entry.version),
            label: entry.invalid
              ? t("table.pinnedInvalid", { version: entry.version })
              : entry.createdAt
                ? t("table.pinnedAt", {
                    version: entry.version,
                    date: date.format(new Date(entry.createdAt)),
                  })
                : t("table.pinned", { version: entry.version }),
          })),
        ]}
        onValueChange={(next) =>
          onChange(next === LATEST ? undefined : Number(next))
        }
      />
    </Field>
  );
}
