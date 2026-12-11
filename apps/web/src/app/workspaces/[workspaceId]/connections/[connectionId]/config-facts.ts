import type { KeyValueItem } from "@netrics/ui/components/key-value-list";

import type { ConfigField } from "@/lib/config-schema";

/** A setting's stored value as text (never a secret: config is plain). */
export function shownValue(value: unknown): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (Array.isArray(value)) return value.map(String).join(", ");
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

/**
 * A connector's stored settings as facts, for a role that may read them
 * but not change them: General's for most connectors, the connector's
 * own card for Search Console and the stores. Unset ones are left out.
 */
export function configFacts(
  fields: readonly ConfigField[],
  config: Record<string, unknown>,
): KeyValueItem[] {
  return fields.flatMap((field) => {
    const value = shownValue(config[field.key]);
    return value === null
      ? []
      : [{ id: `config-${field.key}`, term: field.label, value }];
  });
}
