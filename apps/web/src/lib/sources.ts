import type {
  Connection,
  ConnectorCatalogEntry,
  ConnectorCategory,
} from "@netrics/contracts";

import { sourcesNeedingAttention } from "./app-nav";

/**
 * The connectors as Add source lists them (ADR 0018, design 3c, #306,
 * plan Task 19): which connections need someone to act, how each
 * connector stands in the workspace, its categories, and the connector
 * icon tile.
 */

/** Categories in the order the filter lists them. */
export const CATEGORY_ORDER: readonly ConnectorCategory[] = [
  "seo",
  "web",
  "apps",
  "ads",
  "revenue",
  "other",
];

/** The categories the catalogue has connectors for, in filter order. */
export function presentCategories(
  connectors: readonly Pick<ConnectorCatalogEntry, "category">[],
): ConnectorCategory[] {
  const present = new Set(connectors.map((connector) => connector.category));
  return CATEGORY_ORDER.filter((category) => present.has(category));
}

type AttentionInput = Pick<Connection, "setupPending" | "state">;

/** Whether a connection needs attention, by the shell's definition. */
export function needsAttention(connection: AttentionInput): boolean {
  return sourcesNeedingAttention([connection]) > 0;
}

/** How a connector stands in this workspace, for its catalogue card. */
export interface ConnectorStanding {
  /** How many connections use it. */
  connections: number;
  /** The first of them that needs attention, if any. */
  attentionId: string | null;
}

export function connectorStandings(
  connections: readonly (AttentionInput &
    Pick<Connection, "id" | "connectorId">)[],
): Record<string, ConnectorStanding> {
  const standings: Record<string, ConnectorStanding> = {};
  for (const connection of connections) {
    const standing = (standings[connection.connectorId] ??= {
      connections: 0,
      attentionId: null,
    });
    standing.connections += 1;
    if (standing.attentionId === null && needsAttention(connection)) {
      standing.attentionId = connection.id;
    }
  }
  return standings;
}

/** A refresh interval as a count of its largest whole unit. */
export function refreshInterval(seconds: number): {
  unit: "minutes" | "hours" | "days";
  count: number;
} {
  if (seconds >= 86_400 && seconds % 86_400 === 0) {
    return { unit: "days", count: seconds / 86_400 };
  }
  if (seconds >= 3_600 && seconds % 3_600 === 0) {
    return { unit: "hours", count: seconds / 3_600 };
  }
  return { unit: "minutes", count: Math.max(1, Math.round(seconds / 60)) };
}

/** Up to two initials of a name: "Google Search Console" → "GS". */
export function connectorInitials(name: string): string {
  const words = name
    .split(/[\s\-–—_/]+/)
    .map((word) => word.replace(/[^\p{L}\p{N}]/gu, ""))
    .filter((word) => word !== "");
  if (words.length === 0) {
    return "?";
  }
  if (words.length === 1) {
    return words[0]!.charAt(0).toUpperCase();
  }
  return (words[0]!.charAt(0) + words[1]!.charAt(0)).toUpperCase();
}

/**
 * A connector logo's SVG as an image address (#965). An SVG in an `<img>`
 * runs no script and loads nothing; the CSP allows `data:` images.
 */
export function logoDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
