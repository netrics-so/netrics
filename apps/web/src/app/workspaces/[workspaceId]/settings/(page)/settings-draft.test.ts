import { describe, expect, it } from "vitest";

import type { Workspace } from "@netrics/contracts";

import {
  sameSettings,
  settingsDraft,
  settingsFieldOfError,
  settingsPatch,
  settingsRebase,
  timeZoneOptions,
  type SettingsDraft,
} from "./settings-draft";

const workspace: Workspace = {
  id: "00000000-0000-4000-8000-000000000001",
  name: "Acme",
  timeZone: "Europe/Berlin",
  displayCurrency: "EUR",
  screenLocale: null,
  createdAt: "2026-12-01T10:00:00.000Z",
};
const stored: SettingsDraft = settingsDraft(workspace);

describe("settingsDraft", () => {
  it("takes the four settings", () => {
    expect(stored).toEqual({
      name: "Acme",
      timeZone: "Europe/Berlin",
      screenLocale: null,
      displayCurrency: "EUR",
    });
  });
});

describe("settingsPatch", () => {
  it("nothing changed → null", () => {
    expect(settingsPatch(stored, { ...stored })).toBeNull();
    // Spaces around the name are not a change: the server trims them.
    expect(settingsPatch(stored, { ...stored, name: "  Acme " })).toBeNull();
  });

  it("two changed fields → exactly those two", () => {
    expect(
      settingsPatch(stored, {
        ...stored,
        name: " Acme GmbH ",
        timeZone: "America/New_York",
      }),
    ).toEqual({ name: "Acme GmbH", timeZone: "America/New_York" });
  });

  it("a cleared currency → { displayCurrency: null }", () => {
    expect(settingsPatch(stored, { ...stored, displayCurrency: null })).toEqual(
      { displayCurrency: null },
    );
  });

  it("a screens' language set and set back to automatic", () => {
    expect(settingsPatch(stored, { ...stored, screenLocale: "de" })).toEqual({
      screenLocale: "de",
    });
    expect(settingsPatch({ ...stored, screenLocale: "de" }, stored)).toEqual({
      screenLocale: null,
    });
  });
});

describe("settingsFieldOfError", () => {
  it.each([
    ["currency_not_covered", "displayCurrency"],
    ["currency_conversion_off", "displayCurrency"],
    ["time_zone_unknown", "timeZone"],
    ["name_empty", "name"],
    ["invalid_request", null],
    ["forbidden", null],
    ["workspace_not_found", null],
    ["rate_limited", null],
    ["toString", null],
  ])("%s → %s", (code, field) => {
    expect(settingsFieldOfError(code)).toBe(field);
  });
});

describe("timeZoneOptions", () => {
  const winter = new Date("2026-12-22T12:00:00Z");

  it("timeZoneOptions keeps a stored zone the browser does not list and gives each option its offset", () => {
    const listed = Intl.supportedValuesOf("timeZone");
    // An alias the browser does not list as a zone of its own.
    expect(listed).not.toContain("US/Pacific");
    const options = timeZoneOptions("US/Pacific", winter, "en");
    expect(options[0]).toEqual({
      value: "US/Pacific",
      label: "US/Pacific",
      description: "UTC-8",
    });
    expect(options).toHaveLength(listed.length + 1);
    expect(options.find((o) => o.value === "Europe/Berlin")).toEqual({
      value: "Europe/Berlin",
      label: "Europe/Berlin",
      description: "UTC+1",
    });
    // India's zone (its name differs between engines): half an hour.
    expect(options.some((o) => o.description === "UTC+5:30")).toBe(true);
    for (const option of options) expect(option.description).toMatch(/^UTC/);
  });

  it("lists a listed stored zone once, and says UTC for no offset", () => {
    const options = timeZoneOptions("Europe/Berlin", winter, "de");
    expect(options.filter((o) => o.value === "Europe/Berlin")).toHaveLength(1);
    expect(options).toHaveLength(Intl.supportedValuesOf("timeZone").length);
    expect(options.find((o) => o.value === "Europe/London")?.description).toBe(
      "UTC",
    );
    // Summer time moves the offset.
    const summer = timeZoneOptions(
      "UTC",
      new Date("2026-07-01T12:00:00Z"),
      "en",
    );
    expect(summer[0]).toEqual({
      value: "UTC",
      label: "UTC",
      description: "UTC",
    });
    expect(summer.find((o) => o.value === "Europe/Berlin")?.description).toBe(
      "UTC+2",
    );
  });

  it("gives an empty offset to a zone it cannot format", () => {
    const [first] = timeZoneOptions("Not/AZone", winter, "en");
    expect(first).toEqual({
      value: "Not/AZone",
      label: "Not/AZone",
      description: "",
    });
  });
});

describe("settingsRebase", () => {
  it("takes the server's new values where the person changed nothing", () => {
    const after = { ...stored, name: "Acme Corp" };
    expect(settingsRebase(stored, after, { ...stored })).toEqual(after);
  });

  it("keeps the person's changes and takes the rest", () => {
    const after = { ...stored, name: "Acme Corp", timeZone: "UTC" };
    const draft = { ...stored, timeZone: "America/New_York" };
    expect(settingsRebase(stored, after, draft)).toEqual({
      ...stored,
      name: "Acme Corp",
      timeZone: "America/New_York",
    });
    // A changed name stays the person's.
    expect(
      settingsRebase(stored, after, { ...stored, name: "Mine" }).name,
    ).toBe("Mine");
  });

  it("sameSettings compares the four values", () => {
    expect(sameSettings(stored, { ...stored })).toBe(true);
    expect(sameSettings(stored, { ...stored, screenLocale: "de" })).toBe(false);
  });
});
