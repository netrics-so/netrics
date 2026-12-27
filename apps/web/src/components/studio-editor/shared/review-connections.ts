import { connectorHasReviews } from "@netrics/domain";

import type { StudioConnection } from "@/lib/studio-widgets";

/** Connections that keep review text, by name. */
export function reviewConnectionIds(
  connections: Readonly<Record<string, StudioConnection>> | undefined,
): string[] {
  return Object.entries(connections ?? {})
    .filter(([, connection]) =>
      connectorHasReviews(connection.connectorId ?? ""),
    )
    .sort(([, a], [, b]) => a.name.localeCompare(b.name))
    .map(([id]) => id);
}
