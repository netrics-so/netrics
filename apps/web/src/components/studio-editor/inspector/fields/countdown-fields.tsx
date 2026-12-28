"use client";

import { Field } from "@netrics/ui/components/field";
import { FieldGroup } from "@netrics/ui/components/field-group";
import { Input } from "@netrics/ui/components/input";
import { Switch } from "@netrics/ui/components/switch";

import { countdownDoneText, parseCountdownTarget } from "@netrics/domain";

import { useLocale, useT } from "@/lib/i18n/client";

import { useStudio } from "../../context/studio-context";
import { useHeld } from "../../session/use-held";
import type { FamilyContext } from "../families/types";
import { ZoneField } from "./zone-field";

/*
 * A countdown's fields (ADR 0019 section 8; spec "Per type"). Content: Date
 * and Time (a local date and
 * time in the years 2000 to 2100; a past one still saves, the widget then
 * shows its text) and the Time zone (the workspace's first). While the
 * two do not make a moment (a date cleared, a year past 2100) what was
 * typed is held as unfinished: the field says so, Save refuses and its
 * issue leads to the part that is wrong; the draft keeps the last target.
 * Style: Show target and the text when reached.
 */

/** The Date and Time fields' ids: a held target's issue leads to them. */
export function countdownFieldIds(widgetId: string) {
  return {
    date: `countdown-date-${widgetId}`,
    time: `countdown-time-${widgetId}`,
  };
}

/** "YYYY-MM-DDTHH:mm" in two parts; a part missing is "". */
function parts(target: string): { date: string; time: string } {
  const [date = "", time = ""] = target.split("T");
  return { date, time: time.slice(0, 5) };
}

/** Whether a date alone is one a target may have (2000 to 2100). */
function dateTakes(date: string): boolean {
  return parseCountdownTarget(`${date}T00:00`) !== null;
}

export function CountdownDataFields({
  widget,
  timeZone,
  updateOptions: options,
}: Pick<FamilyContext<"countdown">, "widget" | "updateOptions"> & {
  /** The workspace's time zone (the target's default zone). */
  timeZone?: string | undefined;
}) {
  const t = useT("studio.fields.countdown");
  const { slide } = useStudio();
  const ids = countdownFieldIds(widget.id);
  // A date or time that is not a moment yet is held; its issue leads to
  // the date while that is not whole, else to the time.
  const target = useHeld({
    key: `field:${widget.id}:target`,
    value: widget.options.target,
    at: {
      widgetId: widget.id,
      slideId: slide?.id ?? null,
      tab: "data",
      fieldId: ids.date,
      label: t("target"),
      issue: t("targetIssue"),
      live: (shown) => (shown as { type?: string }).type === "countdown",
    },
    parse: (text) =>
      parseCountdownTarget(text)
        ? { ok: true, value: text }
        : {
            ok: false,
            issue: null,
            fieldId: dateTakes(parts(text).date) ? ids.time : ids.date,
          },
  });
  const { date, time } = parts(target.text);
  const badDate = target.held && !dateTakes(date);
  const badTime = target.held && !badDate;
  const change = (next: { date: string; time: string }) => {
    const text = `${next.date}T${next.time}`;
    const read = target.onTextChange(text);
    if (read.ok && read.value !== widget.options.target)
      options({ target: read.value }, "typing");
  };
  const workspaceZone = timeZone ?? "UTC";
  return (
    <>
      <FieldGroup label={t("target")} description={t("targetHelp")}>
        {/* Stacked: side by side, Firefox's date field clips its year at
            the 304 px inspector (checked in the three engines). */}
        <div className="flex min-w-0 flex-col gap-3">
          <Field
            label={t("date")}
            {...(badDate ? { error: t("dateInvalid") } : {})}
          >
            <Input
              id={ids.date}
              type="date"
              min="2000-01-01"
              max="2100-12-31"
              required
              value={date}
              onChange={(event) => change({ date: event.target.value, time })}
            />
          </Field>
          <Field
            label={t("time")}
            {...(badTime ? { error: t("timeInvalid") } : {})}
          >
            <Input
              id={ids.time}
              type="time"
              required
              value={time}
              onChange={(event) =>
                change({ date, time: event.target.value.slice(0, 5) })
              }
            />
          </Field>
        </div>
      </FieldGroup>
      <ZoneField
        value={widget.options.timeZone}
        workspaceZone={workspaceZone}
        noneLabel={t("workspaceZone", { zone: workspaceZone })}
        withWorkspace={false}
        onChange={(zone) => options({ timeZone: zone })}
      />
    </>
  );
}

/** A countdown's Style: Show target and the text when reached. */
export function CountdownStyleFields({
  widget,
  updateOptions: options,
}: Pick<FamilyContext<"countdown">, "widget" | "updateOptions">) {
  const t = useT("studio.fields.countdown");
  const locale = useLocale();
  return (
    <>
      <Switch
        label={t("showTarget")}
        description={t("showTargetHelp")}
        checked={widget.options.showTarget}
        onCheckedChange={(showTarget) => options({ showTarget })}
      />
      <Field label={t("doneText")} description={t("doneTextHelp")}>
        <Input
          value={widget.options.doneText ?? ""}
          maxLength={40}
          placeholder={countdownDoneText(null, locale)}
          onChange={(event) =>
            options(
              {
                doneText:
                  event.target.value.trim() === "" ? null : event.target.value,
              },
              "typing",
            )
          }
        />
      </Field>
    </>
  );
}
