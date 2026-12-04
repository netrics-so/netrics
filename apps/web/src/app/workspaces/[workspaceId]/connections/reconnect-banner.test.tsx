import { describe, expect, it, vi } from "vitest";
import type { ConnectionDetail } from "@netrics/contracts";

import { renderI18n } from "@/lib/i18n/test-render";

import { OptionalScopesBanner } from "./reconnect-banner";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
}));

const connection = (
  missing: string[] | undefined,
  authState = "connected",
): ConnectionDetail =>
  ({
    id: "c",
    connectorId: "google-play",
    oauth: {
      provider: "google",
      accountEmail: null,
      grantedScopes: [],
      ...(missing ? { missingOptionalScopes: missing } : {}),
    },
    state: { authState, authReason: null },
  }) as unknown as ConnectionDetail;

const render = (
  value: ConnectionDetail,
  locale: "en" | "de" = "en",
  canUpdate = true,
) =>
  renderI18n(
    <OptionalScopesBanner
      workspaceId="w"
      connection={value}
      canUpdate={canUpdate}
      returnPath="/workspaces/w/connections/c"
    />,
    locale,
  );

describe("the reconnect notice for website matching (#987)", () => {
  it("asks a grant without the optional scope to reconnect, in English and German", () => {
    const missing = connection([
      "https://www.googleapis.com/auth/androidpublisher",
    ]);
    expect(render(missing)).toContain("Reconnect to enable website matching.");
    expect(render(missing, "de")).toContain(
      "Neu verbinden, um Websites zuzuordnen.",
    );
    expect(render(missing, "en", false)).toContain(
      "Ask a workspace owner, admin or editor to reconnect it.",
    );
  });

  it("says nothing when no optional scope is missing, or the grant is broken", () => {
    expect(render(connection(undefined))).toBe("");
    expect(render(connection(["scope"], "needs_reauthorization"))).toBe("");
  });
});
