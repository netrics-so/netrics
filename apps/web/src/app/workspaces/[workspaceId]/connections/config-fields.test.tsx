// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { ConfigFields } from "./config-fields";
import {
  coerceConfigValues,
  initialConfigValues,
  parseConfigSchema,
} from "@/lib/config-schema";
import { mountI18n } from "@/lib/i18n/test-render";
import {
  accessibleDescription,
  allByRole,
  byLabel,
  byRole,
} from "@/test/roles";

// A list of entries in a connector's configuration (#874): the HTTP check
// connector's checks, one fieldset each, kept as JSON in the form state.

const schema = {
  type: "object",
  properties: {
    checks: {
      type: "array",
      title: "Checks",
      description: "URLs to request.",
      minItems: 1,
      maxItems: 2,
      items: {
        type: "object",
        properties: {
          name: { type: "string", title: "Name" },
          method: { type: "string", enum: ["GET", "HEAD"], default: "GET" },
          timeoutSeconds: { type: "integer", title: "Time limit", default: 10 },
          headers: { type: "string", title: "Headers", format: "multiline" },
        },
        required: ["name"],
      },
    },
  },
  required: ["checks"],
};

const fields = parseConfigSchema(schema);

describe("config lists (#874)", () => {
  it("starts a required list with one entry of defaults", () => {
    const values = initialConfigValues(fields);
    expect(JSON.parse(values.checks!)).toEqual([
      { method: "GET", timeoutSeconds: "10" },
    ]);
  });

  it("prefills the entries of an existing config", () => {
    const values = initialConfigValues(fields, {
      checks: [{ name: "Site", timeoutSeconds: 3 }],
    });
    expect(JSON.parse(values.checks!)).toEqual([
      { name: "Site", method: "GET", timeoutSeconds: "3" },
    ]);
  });

  it("coerces every entry: numbers parsed, empty values left out", () => {
    const config = coerceConfigValues(fields, {
      checks: JSON.stringify([
        { name: "Site", method: "HEAD", timeoutSeconds: "5", headers: "" },
        { name: "Api", method: "", timeoutSeconds: "" },
      ]),
    });
    expect(config).toEqual({
      checks: [
        { name: "Site", method: "HEAD", timeoutSeconds: 5 },
        { name: "Api" },
      ],
    });
    expect(coerceConfigValues(fields, { checks: "not json" })).toEqual({
      checks: [],
    });
  });

  it.each(["en", "de"] as const)(
    "renders an entry's fields and the add button (%s)",
    async (locale) => {
      ({ unmount } = await mountI18n(
        <ConfigFields
          fields={fields}
          values={initialConfigValues(fields)}
          onChange={() => {}}
        />,
        locale,
      ));
      const de = locale === "de";
      const list = byRole("group", /^Checks/);
      expect(accessibleDescription(list)).toContain(
        de ? "Höchstens 2 Einträge." : "At most 2 entries.",
      );
      const entry = byRole("group", de ? "Eintrag 1" : "Entry 1", list);
      // The ids the journeys fill in by.
      expect(byLabel(/^Name/, entry).id).toBe("config-checks-0-name");
      expect(byRole("combobox", /^method/, entry).id).toBe(
        "config-checks-0-method",
      );
      const headers = byLabel(/^Headers/, entry);
      expect(headers.id).toBe("config-checks-0-headers");
      expect(headers.tagName).toBe("TEXTAREA");
      byRole("button", de ? "Eintrag hinzufügen" : "Add an entry", list);
      // One entry of a list that needs one: nothing to remove.
      expect(allByRole("button", de ? /entfernen/ : /Remove/)).toHaveLength(0);
    },
  );

  it("offers removing entries above the minimum and stops adding at the maximum", async () => {
    ({ unmount } = await mountI18n(
      <ConfigFields
        fields={fields}
        values={{ checks: JSON.stringify([{ name: "a" }, { name: "b" }]) }}
        onChange={() => {}}
      />,
    ));
    byRole("button", "Remove entry 1");
    byRole("button", "Remove entry 2");
    expect(allByRole("button", "Add an entry")).toHaveLength(0);
  });
});

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
});

/** Types `value` into `input` as a user would (React hears an input event). */
async function type(input: HTMLElement, value: string) {
  const proto =
    input instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("a yes/no field", () => {
  it.each([
    ["en", ["—", "Yes", "No"]],
    ["de", ["—", "Ja", "Nein"]],
  ] as const)("offers none, yes and no (%s)", async (locale, labels) => {
    const flags = parseConfigSchema({
      type: "object",
      properties: { flag: { type: "boolean", title: "Flag" } },
    });
    ({ unmount } = await mountI18n(
      <ConfigFields fields={flags} values={{}} onChange={() => {}} />,
      locale,
    ));
    const flag = byRole("combobox", /^Flag/);
    await act(async () => flag.click());
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(allByRole("option").map((option) => option.textContent)).toEqual(
      labels,
    );
  });
});

describe("a provider's refusal (Review Focus 5)", () => {
  const hostFields = parseConfigSchema({
    type: "object",
    properties: {
      host: {
        type: "string",
        title: "Host",
        description: "The address of your instance.",
      },
    },
    required: ["host"],
  });
  let refuse: (errors: Record<string, string>) => void = () => {};
  function Form() {
    const [values, setValues] = useState<Record<string, string>>({});
    const [errors, setErrors] = useState<Record<string, string>>({});
    refuse = setErrors;
    return (
      <ConfigFields
        fields={hostFields}
        values={values}
        errors={errors}
        onChange={(key, value) =>
          setValues((current) => ({ ...current, [key]: value }))
        }
      />
    );
  }

  it("a provider error keeps what was typed, tied to the field", async () => {
    ({ unmount } = await mountI18n(<Form />));
    const host = byLabel("Host") as HTMLInputElement;
    expect(accessibleDescription(host)).toBe("The address of your instance.");
    await type(host, "posthog.example");
    await act(async () => refuse({ host: "The host did not answer." }));
    expect(host.value).toBe("posthog.example");
    expect(host.getAttribute("aria-invalid")).toBe("true");
    expect(accessibleDescription(host)).toBe("The host did not answer.");
  });
});
