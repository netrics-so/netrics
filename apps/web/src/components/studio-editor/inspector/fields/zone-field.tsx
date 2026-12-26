"use client";

import { Combobox } from "@netrics/ui/components/combobox";
import { Field } from "@netrics/ui/components/field";

import { useT } from "@/lib/i18n/client";
import { clockTimeZones } from "@/lib/studio-inspector";

/*
 * A time zone (spec "Per type": the clock's and the countdown's; web UI
 * redesign, stage 5, Task 17): a `Combobox` of the IANA zones that
 * searches, with the choice for none first ("Local time of the screen"
 * for a clock, "Workspace (Europe/Berlin)" for a countdown) and the
 * workspace's zone next. A stored zone the browser does not list reads
 * as itself.
 */

/** None: the Combobox's value for null (a value is text). */
const NONE = "__none__";

const zoneLabel = (zone: string) => zone.replaceAll("_", " ");

export function ZoneField({
  value,
  workspaceZone,
  noneLabel,
  withWorkspace,
  description,
  onChange,
}: {
  value: string | null;
  workspaceZone: string;
  /** What null means, offered first. */
  noneLabel: string;
  /** Whether the workspace's zone is a choice of its own (a clock's). */
  withWorkspace: boolean;
  description?: string;
  onChange: (zone: string | null) => void;
}) {
  const t = useT("studio.fields.clock");
  const zones = clockTimeZones(workspaceZone).slice(withWorkspace ? 0 : 1);
  return (
    <Field label={t("timeZone")} {...(description ? { description } : {})}>
      <Combobox
        options={[
          { value: NONE, label: noneLabel },
          ...zones.map((zone) => ({ value: zone, label: zoneLabel(zone) })),
        ]}
        value={value ?? NONE}
        onValueChange={(next) => {
          const zone = next === NONE ? null : next;
          if (zone !== value) onChange(zone);
        }}
        labelOf={(zone) => zoneLabel(zone)}
        searchLabel={t("zoneSearch")}
        emptyLabel={t("zoneEmpty")}
      />
    </Field>
  );
}
