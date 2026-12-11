import type {
  ConnectionPreviewResponse,
  ConnectorCatalogEntry,
  SignedKeyPairResponse,
} from "@netrics/contracts";

import type { Picked } from "../config-options-picker";
import {
  presetRetentionValues,
  type RetentionValues,
} from "../retention-fields";
import { initialConfigValues, parseConfigSchema } from "@/lib/config-schema";
import { emptyKeyValues, signedKeyStrategyOf } from "@/lib/signed-key";

/**
 * What is typed and checked for one connector in Add source (plan Task
 * 19). It lives in the page's memory only, one per connector, so going
 * back to choose and on to another connector loses nothing, and a reload
 * starts afresh (the secrets are never stored in the browser).
 */
export type Draft = {
  name: string;
  token: string;
  keyValues: Record<string, string>;
  /** A key pair netrics generated (ADR 0020 §3). */
  keyPair: SignedKeyPairResponse | null;
  configValues: Record<string, string>;
  /** The last check's answer; the pick step needs a passed one. */
  preview: ConnectionPreviewResponse | null;
  /** The resources ticked at pick (null: all of them). */
  selectedResources: ReadonlySet<string> | null;
  /** The App Store's app picker's choice (null: every app). */
  appSelection: string[] | null;
  retention: RetentionValues;
  /** Picked config choices with their resources (#891). */
  pickedOwners: Readonly<Record<string, Picked | null>>;
  /** Something was typed or generated: leaving asks first. */
  typed: boolean;
};

export function newDraft(connector: ConnectorCatalogEntry): Draft {
  const strategy = signedKeyStrategyOf(connector);
  return {
    name: connector.name,
    token: "",
    keyValues: strategy ? emptyKeyValues(strategy) : {},
    keyPair: null,
    configValues: initialConfigValues(
      parseConfigSchema(connector.configSchema),
    ),
    preview: null,
    selectedResources: null,
    appSelection: null,
    retention: presetRetentionValues(connector.datasets ?? []),
    pickedOwners: {},
    typed: false,
  };
}

/** A check that passed: the pick step may open. */
export function hasPreview(draft: Draft | undefined): boolean {
  return draft?.preview?.check.ok === true;
}
