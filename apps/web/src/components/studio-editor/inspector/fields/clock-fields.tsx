"use client";

import { Select } from "@netrics/ui/components/select";
import { SegmentedControl } from "@netrics/ui/components/segmented-control";
import { Field } from "@netrics/ui/components/field";
import { Switch } from "@netrics/ui/components/switch";

import type { DashboardWidget } from "@netrics/contracts";

import { useT } from "@/lib/i18n/client";

import type { WidgetPanelProps } from "./widget-fields-props";
import { ZoneField } from "./zone-field";

/*
 * A clock's fields (spec "Per type"; web UI redesign, stage 5, Task 17).
 * Content: the Time zone ("Local time of the screen" first: each screen's
 * own, #736). Style: Hours (24 h / 12 h), Show date and, with a date, its
 * format, and Show time zone.
 */

type ClockWidget = Extract<DashboardWidget, { type: "clock" }>;

export function ClockDataFields({
  widget,
  timeZone,
  dispatch,
}: WidgetPanelProps & { widget: ClockWidget }) {
  const t = useT("studio.fields.clock");
  return (
    <ZoneField
      value={widget.options.timeZone}
      workspaceZone={timeZone ?? "UTC"}
      noneLabel={t("viewerZone")}
      withWorkspace
      description={t("timeZoneHelp")}
      onChange={(zone) =>
        dispatch({
          type: "updateWidgetOptions",
          widgetId: widget.id,
          patch: { timeZone: zone },
        })
      }
    />
  );
}

/** A clock's Style: hours, the date and its format, the zone line. */
export function ClockStyleFields({
  widget,
  dispatch,
}: Pick<WidgetPanelProps, "dispatch"> & { widget: ClockWidget }) {
  const t = useT("studio.fields.clock");
  const options = (patch: object) =>
    dispatch({ type: "updateWidgetOptions", widgetId: widget.id, patch });
  return (
    <>
      <SegmentedControl
        label={t("hours")}
        description={t("hoursHelp")}
        options={[
          { value: "24", label: t("hours24") },
          { value: "12", label: t("hours12") },
        ]}
        value={widget.options.hour12 ? "12" : "24"}
        onValueChange={(next) => {
          const hour12 = next === "12";
          if (hour12 !== widget.options.hour12) options({ hour12 });
        }}
      />
      <Switch
        label={t("showDate")}
        checked={widget.options.showDate}
        onCheckedChange={(showDate) => options({ showDate })}
      />
      {widget.options.showDate ? (
        <Field label={t("dateStyle")}>
          <Select
            options={[
              { value: "short", label: t("dateShort") },
              { value: "long", label: t("dateLong") },
            ]}
            value={widget.options.dateStyle}
            onValueChange={(next) => {
              const dateStyle = next === "long" ? "long" : "short";
              if (dateStyle !== widget.options.dateStyle)
                options({ dateStyle });
            }}
          />
        </Field>
      ) : null}
      <Switch
        label={t("showZone")}
        description={t("zoneHelp")}
        checked={widget.options.showZone}
        onCheckedChange={(showZone) => options({ showZone })}
      />
    </>
  );
}
