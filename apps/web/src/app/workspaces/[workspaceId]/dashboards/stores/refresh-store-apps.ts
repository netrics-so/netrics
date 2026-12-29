import { listConnectionResources } from "@/lib/api";

/*
 * "Refresh apps", for the App Portfolio's wizard and its installed Apps
 * tab: each chosen store source's apps read from its store, four at a
 * time; a source that fails keeps its known apps.
 */

/** A store source's app as the choices know it. */
export type KnownApp = { id: string; name: string };

/**
 * `known` with the apps a store read gives, each app once (by id), a
 * renamed app under its new name, the known order first.
 */
export function withReadApps(
  known: readonly KnownApp[],
  read: readonly KnownApp[],
): KnownApp[] {
  return [
    ...new Map(
      [...known, ...read.map(({ id, name }) => ({ id, name }))].map((app) => [
        app.id,
        app,
      ]),
    ).values(),
  ];
}

/**
 * Reads the apps of each of `sources` from its store, four at a time, and
 * hands each answer to `received`. True when every source answered.
 */
export async function refreshStoreApps(
  workspaceId: string,
  sources: readonly { id: string }[],
  received: (connectionId: string, apps: KnownApp[]) => void,
): Promise<boolean> {
  let failed = false;
  for (let offset = 0; offset < sources.length; offset += 4) {
    const batch = sources.slice(offset, offset + 4);
    const results = await Promise.allSettled(
      batch.map((source) => listConnectionResources(workspaceId, source.id)),
    );
    results.forEach((outcome, index) => {
      if (outcome.status === "rejected") failed = true;
      else received(batch[index]!.id, outcome.value.resources);
    });
  }
  return !failed;
}
