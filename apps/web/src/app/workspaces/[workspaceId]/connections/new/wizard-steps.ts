import type { ConnectorCatalogEntry } from "@netrics/contracts";

import { APPLE_ADS_PROVIDER, signedKeyStrategyOf } from "@/lib/signed-key";

/*
 * The steps of Add source (plan Task 19) and which one a URL opens. The
 * step lives in the URL (`?step=`), owned by the page, and never resolves
 * ahead of what exists (packages/ui README "Wizard", Review Focus 4):
 *
 * - `connections/new`: choose a connector.
 * - `?connector=<id>` (`&step=connect`): its sign-in and settings.
 * - `?connector=<id>&step=pick`: what to sync, once the check passed. The
 *   typed secrets live in memory only, so a reload here returns to
 *   connect (Finding 6).
 * - `?connection=<id>`: a connection created at the provider's sign-in
 *   (OAuth): pending, its settings are picked here (FinishSetup).
 * - `?connection=<id>&step=done`: what was created and where to go next.
 */

export const WIZARD_STEPS = ["choose", "connect", "pick", "done"] as const;
export type WizardStep = (typeof WIZARD_STEPS)[number];

/** Signs in only at the provider (OAuth): created there, set up after. */
export function oauthOnly(connector: ConnectorCatalogEntry): boolean {
  return (
    connector.authStrategies.length > 0 &&
    connector.authStrategies.every((strategy) => strategy.strategy === "oauth2")
  );
}

/** Apple Ads' guided setup chooses its ad accounts itself (#375). */
export function guidedSetup(connector: ConnectorCatalogEntry): boolean {
  return signedKeyStrategyOf(connector)?.provider === APPLE_ADS_PROVIDER;
}

/** Whether the connector leaves something to choose after its check. */
function hasPick(connector: ConnectorCatalogEntry): boolean {
  if (guidedSetup(connector)) return false;
  // A connection made at the provider is pending until its settings are
  // saved (ADR 0012): that happens at pick.
  if (oauthOnly(connector)) return true;
  return (
    connector.supportsResourceSelection === true ||
    (connector.configOptions?.length ?? 0) > 0 ||
    (connector.datasets?.length ?? 0) > 0
  );
}

/**
 * The steps the Stepper shows: all four until a connector is chosen,
 * then "pick" only when the connector has something to pick.
 */
export function stepsFor(
  connector: ConnectorCatalogEntry | null,
): WizardStep[] {
  if (!connector || hasPick(connector)) return [...WIZARD_STEPS];
  return WIZARD_STEPS.filter((step) => step !== "pick");
}

/**
 * The step a URL opens, never ahead of what exists: no connector (or one
 * that cannot be connected here) is "choose"; "pick" needs a previewed
 * draft, else "connect"; a pending connection (`?connection=`) is
 * "pick", a finished one "done". Anything else asked for a chosen
 * connector, an unknown step included, opens its first open step,
 * "connect".
 */
export function resolveStep(input: {
  requested: string | undefined;
  connector: ConnectorCatalogEntry | null;
  hasDraft: boolean;
  connection: { setupPending: boolean } | null;
}): WizardStep {
  const { requested, connector, hasDraft, connection } = input;
  if (connection) return connection.setupPending ? "pick" : "done";
  if (!connector || !connector.available) return "choose";
  if (requested === "choose") return "choose";
  if (requested === "pick" && hasDraft && stepsFor(connector).includes("pick"))
    return "pick";
  return "connect";
}

/**
 * The URL of a step: `base` is the wizard's path. Choose keeps its
 * search and category (`q`, `category`), so coming back to it by a link
 * finds it as it was left.
 */
export function stepHref(
  base: string,
  to:
    | {
        step: "choose";
        connector?: string | null;
        q?: string;
        category?: string;
      }
    | { step: "connect" | "pick"; connector: string }
    | { step: "done"; connection: string },
): string {
  const params = new URLSearchParams();
  if (to.step === "done") {
    params.set("connection", to.connection);
    params.set("step", "done");
  } else if (to.step === "choose") {
    if (to.connector) {
      params.set("connector", to.connector);
      params.set("step", "choose");
    }
    if (to.q?.trim()) params.set("q", to.q);
    if (to.category && to.category !== "all")
      params.set("category", to.category);
  } else {
    params.set("connector", to.connector);
    params.set("step", to.step);
  }
  const query = params.toString();
  return query ? `${base}?${query}` : base;
}
