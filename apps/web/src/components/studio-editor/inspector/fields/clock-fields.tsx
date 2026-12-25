"use client";

import type { DashboardWidget } from "@netrics/contracts";

import { useT } from "@/lib/i18n/client";
import { clockTimeZones } from "@/lib/studio-inspector";

import { Check } from "./field-parts";
import type { WidgetPanelProps } from "./widget-fields-props";

// A clock's fields (web UI redesign, stage 5, Task 13): moved unchanged from
// widget-panel.tsx.

export function ClockStyleFields({
  widget,
  timeZone,
  dispatch,
}: WidgetPanelProps & {
  widget: Extract<DashboardWidget, { type: "clock" }>;
}) {
  const t = useT("studio.widgetPanel");
  const options = (patch: object) =>
    dispatch({ type: "updateWidgetOptions", widgetId: widget.id, patch });

  switch (widget.type) {
    case "clock": {
      const workspaceZone = timeZone ?? "UTC";
      return (
        <fieldset>
          <legend>{t("clock")}</legend>
          <div className="field">
            <label htmlFor="widget-time-zone">{t("timeZone")}</label>
            <select
              id="widget-time-zone"
              value={widget.options.timeZone ?? ""}
              onChange={(event) =>
                options({ timeZone: event.target.value || null })
              }
            >
              {/* No zone: each screen's own (#736). */}
              <option value="">{t("viewerZone")}</option>
              {clockTimeZones(workspaceZone).map((zone) => (
                <option key={zone} value={zone}>
                  {zone.replaceAll("_", " ")}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="widget-hour-cycle">{t("hours")}</label>
            <select
              id="widget-hour-cycle"
              value={widget.options.hour12 ? "12" : "24"}
              onChange={(event) =>
                options({ hour12: event.target.value === "12" })
              }
            >
              <option value="24">{t("hours24")}</option>
              <option value="12">{t("hours12")}</option>
            </select>
          </div>
          <Check
            checked={widget.options.showDate}
            onChange={(showDate) => options({ showDate })}
          >
            {t("date")}
          </Check>
          {widget.options.showDate ? (
            <div className="field">
              <label htmlFor="widget-date-style">{t("dateStyle")}</label>
              <select
                id="widget-date-style"
                value={widget.options.dateStyle}
                onChange={(event) =>
                  options({
                    dateStyle: event.target.value === "long" ? "long" : "short",
                  })
                }
              >
                <option value="short">{t("dateShort")}</option>
                <option value="long">{t("dateLong")}</option>
              </select>
            </div>
          ) : null}
          <Check
            checked={widget.options.showZone}
            onChange={(showZone) => options({ showZone })}
          >
            {t("showZone")}
          </Check>
          <p className="help">{t("zoneHelp")}</p>
        </fieldset>
      );
    }
  }
}
