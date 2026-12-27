// @vitest-environment jsdom
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

import { Field } from "@netrics/ui/components/field";
import { afterEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { choose, optionsOf } from "@/test/interact";
import { byRole } from "@/test/roles";

import { ALL_APPS, AppPicker } from "./app-picker";

/*
 * The app (or site, or other resource) a metric or a latest review reads
 * (#194, ADR 0019 section 12): all of them, or one; one the list lost
 * stays listed under its stored name. One sentinel for "all" and one set
 * of words for both pickers.
 */

const apps = [
  { id: "1001", name: "Focus" },
  { id: "1002", name: null },
];

let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
});

async function picker(
  value: string,
  {
    locale = "en",
    plural = "apps",
    storedName = null,
    onValueChange = () => {},
  }: {
    locale?: "en" | "de";
    plural?: string;
    storedName?: string | null;
    onValueChange?: (value: string) => void;
  } = {},
) {
  mounted = await mountI18n(
    <Field label="App">
      <AppPicker
        value={value}
        apps={apps}
        plural={plural}
        storedName={storedName}
        onValueChange={onValueChange}
      />
    </Field>,
    locale,
  );
  return byRole("combobox", "App");
}

/** The options offered, by name. */
const offered = async (combobox: HTMLElement) =>
  (await optionsOf(combobox)).map((name) => name.trim());

/** Every source file under `dir`, recursively. */
function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? sources(join(dir, entry.name))
      : /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)
        ? [join(dir, entry.name)]
        : [],
  );
}

describe("AppPicker", () => {
  it("one sentinel and one set of words", async () => {
    const changed = vi.fn();
    const combobox = await picker(ALL_APPS, { onValueChange: changed });
    expect(combobox.textContent).toContain("All apps");
    expect(await offered(combobox)).toEqual(["All apps", "Focus", "1002"]);
    await choose(combobox, "Focus");
    expect(changed).toHaveBeenLastCalledWith("1001");
    await mounted!.unmount();
    // The same words in German, with the noun the caller gives.
    const german = await picker(ALL_APPS, { locale: "de", plural: "Apps" });
    expect(await offered(german)).toEqual(["Alle Apps", "Focus", "1002"]);
    // No other "all" sentinel in the Studio: the pickers read this one.
    const root = join(__dirname, "../../..");
    const scanned = sources(root);
    // The scan sees the Studio (the picker's own file among many), so an
    // empty result means none, not a scan that read nothing.
    expect(scanned.some((file) => file.endsWith("app-picker.tsx"))).toBe(true);
    expect(scanned.length).toBeGreaterThan(100);
    const others = scanned.filter(
      (file) =>
        /"__all__"|":all"/.test(readFileSync(file, "utf8")) &&
        !file.endsWith("app-picker.tsx"),
    );
    expect(others.map((file) => relative(root, file))).toEqual([]);
  });

  it("keeps a stored app the list lost, under its stored name", async () => {
    const combobox = await picker("1009", { storedName: "Old app" });
    expect(combobox.textContent).toContain("Old app");
    expect(await offered(combobox)).toEqual([
      "All apps",
      "Old app",
      "Focus",
      "1002",
    ]);
  });

  it("names a site connection's choice by its noun", async () => {
    const combobox = await picker(ALL_APPS, { plural: "sites" });
    expect(combobox.textContent).toContain("All sites");
  });
});
