import type { Workspace } from "@netrics/contracts";
import type { Locale } from "@netrics/domain";

/*
 * The Settings page's one form (spec "Settings"), as pure data: what the
 * form holds, what one Save sends (only what changed), which field a
 * refusal belongs to, and the time zones it offers.
 */

/** The danger card's id: old links' `#delete-workspace` (settingsHref). */
export const DELETE_CARD_ID = "delete-workspace";

/** What the form edits: the four settings of `PATCH /v1/workspaces/:id`. */
export type SettingsDraft = {
  name: string;
  timeZone: string;
  /** null: the screens follow the installation's default. */
  screenLocale: Locale | null;
  /** null: amounts per currency, exact. */
  displayCurrency: string | null;
};

/** The workspace's stored settings, as the form starts. */
export function settingsDraft(workspace: Workspace): SettingsDraft {
  return {
    name: workspace.name,
    timeZone: workspace.timeZone,
    screenLocale: workspace.screenLocale,
    displayCurrency: workspace.displayCurrency,
  };
}

/**
 * What one Save sends: only the fields that differ from what is stored
 * (the name compared and sent without the spaces around it, as the server
 * trims it); null when nothing does, so Save has nothing to send.
 */
export function settingsPatch(
  stored: SettingsDraft,
  draft: SettingsDraft,
): Partial<SettingsDraft> | null {
  const patch: Partial<SettingsDraft> = {};
  const name = draft.name.trim();
  if (name !== stored.name) patch.name = name;
  if (draft.timeZone !== stored.timeZone) patch.timeZone = draft.timeZone;
  if (draft.screenLocale !== stored.screenLocale)
    patch.screenLocale = draft.screenLocale;
  if (draft.displayCurrency !== stored.displayCurrency)
    patch.displayCurrency = draft.displayCurrency;
  return Object.keys(patch).length > 0 ? patch : null;
}

/** Whether two sets of settings are the same. */
export function sameSettings(a: SettingsDraft, b: SettingsDraft): boolean {
  return (
    a.name === b.name &&
    a.timeZone === b.timeZone &&
    a.screenLocale === b.screenLocale &&
    a.displayCurrency === b.displayCurrency
  );
}

/**
 * The draft on a new baseline (the server's values read again): a field
 * the person left as it was stored takes the new value; one they changed
 * keeps their change. So a rename by someone else reaches a clean Name
 * (and the danger card's question) without dropping typed edits
 * elsewhere.
 */
export function settingsRebase(
  before: SettingsDraft,
  after: SettingsDraft,
  draft: SettingsDraft,
): SettingsDraft {
  const changed = settingsPatch(before, draft) ?? {};
  return {
    name: "name" in changed ? draft.name : after.name,
    timeZone: "timeZone" in changed ? draft.timeZone : after.timeZone,
    screenLocale:
      "screenLocale" in changed ? draft.screenLocale : after.screenLocale,
    displayCurrency:
      "displayCurrency" in changed
        ? draft.displayCurrency
        : after.displayCurrency,
  };
}

/**
 * The codes a refused field comes back with: the server's two currency
 * refusals, and the two the form finds itself before it sends (the
 * server answers a bad name or zone with `invalid_request` only, which
 * names no field).
 */
export const SETTINGS_FIELD_CODES = {
  currency_not_covered: "displayCurrency",
  currency_conversion_off: "displayCurrency",
  time_zone_unknown: "timeZone",
  name_empty: "name",
} as const satisfies Record<string, keyof SettingsDraft>;

/** The field a refusal belongs to; null: it belongs to the whole form. */
export function settingsFieldOfError(code: string): keyof SettingsDraft | null {
  return Object.hasOwn(SETTINGS_FIELD_CODES, code)
    ? SETTINGS_FIELD_CODES[code as keyof typeof SETTINGS_FIELD_CODES]
    : null;
}

/**
 * The zone's offset from UTC at `now` ("UTC+1", "UTC+5:30", "UTC"); ""
 * for a zone this browser cannot format.
 */
function offsetOf(zone: string, now: Date, locale: string): string {
  try {
    const part = new Intl.DateTimeFormat(locale, {
      timeZone: zone,
      timeZoneName: "shortOffset",
    })
      .formatToParts(now)
      .find((p) => p.type === "timeZoneName")?.value;
    if (!part) return "";
    const offset = part.replace(/^(?:GMT|UTC)/, "");
    return offset === "" || /^[+\-\u2212]0$/.test(offset)
      ? "UTC"
      : `UTC${offset}`;
  } catch {
    return "";
  }
}

/**
 * The time zones to choose from: every zone the browser lists
 * (`Intl.supportedValuesOf("timeZone")`), each with its offset at `now`
 * as its second line. The stored zone comes first when the browser does
 * not list it (an alias, or `UTC`, which Chromium leaves out), so the
 * form never shows a stored value as missing.
 */
export function timeZoneOptions(
  stored: string,
  now: Date,
  locale: string,
): { value: string; label: string; description: string }[] {
  const listed = Intl.supportedValuesOf("timeZone");
  const zones = listed.includes(stored) ? listed : [stored, ...listed];
  return zones.map((zone) => ({
    value: zone,
    label: zone,
    description: offsetOf(zone, now, locale),
  }));
}
