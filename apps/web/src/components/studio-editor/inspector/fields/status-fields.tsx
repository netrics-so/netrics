"use client";

import type { DashboardWidget } from "@netrics/contracts";
import { STATUS_MAX_CONNECTIONS } from "@netrics/domain";

import { useLocale, useT } from "@/lib/i18n/client";
import type { StudioConnection } from "@/lib/studio-widgets";

import { Check } from "./field-parts";
import type { WidgetPanelProps } from "./widget-fields-props";

// A status board's fields (web UI redesign, stage 5, Task 13): moved unchanged from
// widget-panel.tsx.

/**
 * A status board's sources (ADR 0019 section 7): every connection, or a
 * checklist of up to 12; and whether rows show the age of the last sync.
 */
function StatusFields({
  widget,
  connections,
  onOptions,
}: {
  widget: Extract<DashboardWidget, { type: "status" }>;
  connections: Readonly<Record<string, StudioConnection>>;
  onOptions: (patch: object) => void;
}) {
  const t = useT("studio.widgetPanel");
  const locale = useLocale();
  const all = Object.entries(connections).sort(([, a], [, b]) =>
    a.name.localeCompare(b.name, locale),
  );
  const chosen = widget.options.connectionIds;
  const selected = new Set(chosen ?? []);
  const toggle = (id: string, on: boolean) => {
    const next = all
      .map(([key]) => key)
      .filter((key) => (key === id ? on : selected.has(key)));
    // At least one chosen source; none left means every source again.
    onOptions({ connectionIds: next.length > 0 ? next : null });
  };
  return (
    <>
      <fieldset>
        <legend>{t("sources")}</legend>
        {all.length === 0 ? <p className="help">{t("noSources")}</p> : null}
        <label className="check">
          <input
            type="radio"
            name="status-sources"
            checked={chosen === null}
            onChange={() => onOptions({ connectionIds: null })}
          />
          {t("allSources")}
        </label>
        <label className="check">
          <input
            type="radio"
            name="status-sources"
            checked={chosen !== null}
            disabled={all.length === 0}
            onChange={() =>
              onOptions({
                connectionIds: all
                  .slice(0, STATUS_MAX_CONNECTIONS)
                  .map(([id]) => id),
              })
            }
          />
          {t("chosenSources")}
        </label>
        {chosen !== null ? (
          <div className="status-sources" role="group">
            {all.map(([id, connection]) => (
              <Check
                key={id}
                checked={selected.has(id)}
                disabled={
                  !selected.has(id) && selected.size >= STATUS_MAX_CONNECTIONS
                }
                onChange={(on) => toggle(id, on)}
              >
                {connection.name}
              </Check>
            ))}
          </div>
        ) : null}
        <p className="help">
          {t("sourcesHelp", { max: STATUS_MAX_CONNECTIONS })}
        </p>
      </fieldset>
      <fieldset>
        <legend>{t("style")}</legend>
        <Check
          checked={widget.options.showAge}
          onChange={(showAge) => onOptions({ showAge })}
        >
          {t("showAge")}
        </Check>
      </fieldset>
    </>
  );
}

export function StatusStyleFields({
  widget,
  connections,
  dispatch,
}: WidgetPanelProps & {
  widget: Extract<DashboardWidget, { type: "status" }>;
}) {
  const options = (patch: object) =>
    dispatch({ type: "updateWidgetOptions", widgetId: widget.id, patch });

  switch (widget.type) {
    case "status":
      return (
        <StatusFields
          widget={widget}
          connections={connections ?? {}}
          onOptions={options}
        />
      );
  }
}
