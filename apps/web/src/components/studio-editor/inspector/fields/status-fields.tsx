"use client";

import { Checkbox } from "@netrics/ui/components/checkbox";
import { FieldGroup } from "@netrics/ui/components/field-group";
import { RadioGroup } from "@netrics/ui/components/radio-group";
import { Switch } from "@netrics/ui/components/switch";

import type { DashboardWidget } from "@netrics/contracts";
import { STATUS_MAX_CONNECTIONS } from "@netrics/domain";

import { useEffect, useRef, useState } from "react";

import { useLocale, useT } from "@/lib/i18n/client";

import type { WidgetPanelProps } from "./widget-fields-props";

/*
 * A status board's fields (ADR 0019 section 7; spec "Per type"; web UI
 * redesign, stage 5, Task 17). Data: Sources, every connection or those
 * chosen (`RadioGroup`), and under "Chosen sources" one checkbox per
 * connection, at most twelve: once twelve are ticked the others are
 * disabled with the limit as their reason. Unticking the last one shows
 * every source again (a board needs at least one). Style: Show age.
 */

type StatusWidget = Extract<DashboardWidget, { type: "status" }>;

export function StatusDataFields({
  widget,
  connections,
  dispatch,
}: WidgetPanelProps & { widget: StatusWidget }) {
  const t = useT("studio.fields.status");
  const locale = useLocale();
  const options = (patch: object) =>
    dispatch({ type: "updateWidgetOptions", widgetId: widget.id, patch });
  const all = Object.entries(connections ?? {}).sort(([, a], [, b]) =>
    a.name.localeCompare(b.name, locale),
  );
  const chosen = widget.options.connectionIds;
  const selected = new Set(chosen ?? []);
  const full = selected.size >= STATUS_MAX_CONNECTIONS;
  // Unticking the last source takes the list (and the focus in it) away:
  // the focus goes to "All sources", the choice that now holds, so the
  // change is heard (fix round 1, B-I2).
  const sources = useRef<HTMLDivElement>(null);
  const [focusAll, setFocusAll] = useState(false);
  useEffect(() => {
    if (!focusAll) return;
    setFocusAll(false);
    sources.current?.querySelector<HTMLElement>('[role="radio"]')?.focus();
  }, [focusAll]);
  const toggle = (id: string, on: boolean) => {
    const next = all
      .map(([key]) => key)
      .filter((key) => (key === id ? on : selected.has(key)));
    // At least one chosen source; none left means every source again.
    options({ connectionIds: next.length > 0 ? next : null });
    if (next.length === 0) setFocusAll(true);
  };
  return (
    <>
      <div ref={sources} className="min-w-0">
        <RadioGroup
          label={t("sources")}
          description={t("sourcesHelp")}
          options={[
            { value: "all", label: t("allSources") },
            {
              value: "chosen",
              label: t("chosenSources"),
              ...(all.length === 0
                ? { disabled: true, description: t("noSources") }
                : {}),
            },
          ]}
          value={chosen === null ? "all" : "chosen"}
          onValueChange={(value) => {
            if (value === "all" && chosen !== null)
              options({ connectionIds: null });
            else if (value === "chosen" && chosen === null && all.length > 0)
              options({
                connectionIds: all
                  .slice(0, STATUS_MAX_CONNECTIONS)
                  .map(([id]) => id),
              });
          }}
        />
      </div>
      {chosen !== null ? (
        <FieldGroup
          label={t("chosenList")}
          description={t("limit", { max: STATUS_MAX_CONNECTIONS })}
        >
          <div className="flex min-w-0 flex-col">
            {all.map(([id, connection]) => {
              const blocked = !selected.has(id) && full;
              return (
                <Checkbox
                  key={id}
                  label={connection.name}
                  checked={selected.has(id)}
                  disabled={blocked}
                  {...(blocked
                    ? {
                        disabledReason: t("limitReached", {
                          max: STATUS_MAX_CONNECTIONS,
                        }),
                      }
                    : {})}
                  onCheckedChange={(on) => toggle(id, on)}
                />
              );
            })}
          </div>
        </FieldGroup>
      ) : null}
    </>
  );
}

/** A status board's Style: Show age. */
export function StatusStyleFields({
  widget,
  dispatch,
}: Pick<WidgetPanelProps, "dispatch"> & { widget: StatusWidget }) {
  const t = useT("studio.fields.status");
  return (
    <Switch
      label={t("showAge")}
      description={t("showAgeHelp")}
      checked={widget.options.showAge}
      onCheckedChange={(showAge) =>
        dispatch({
          type: "updateWidgetOptions",
          widgetId: widget.id,
          patch: { showAge },
        })
      }
    />
  );
}
