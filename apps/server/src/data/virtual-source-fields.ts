import { z } from "zod";
import {
  listObservationDatasets,
  type VirtualSourceFields,
} from "@netrics/database";

import { observationFields, RESOURCE_FIELDS } from "./service.js";

/**
 * Schema-only fields of the virtual sources the data loader reads (a
 * connection's resource list, a connection's observations), for
 * reconciling pinned prepared schemas without their rows (#1024).
 */
export const virtualSourceFields: VirtualSourceFields = async (
  tx,
  workspaceId,
  datasetId,
) => {
  if (datasetId.startsWith("resources:"))
    return RESOURCE_FIELDS.map((field) => ({ ...field }));
  if (datasetId.startsWith("observation:")) {
    const [, connectionId, metricDefinitionId] = datasetId.split(":");
    if (
      !z.uuid().safeParse(connectionId).success ||
      !z.uuid().safeParse(metricDefinitionId).success
    )
      return undefined;
    const [dataset] = await listObservationDatasets(tx, workspaceId, {
      connectionId: connectionId!,
      metricDefinitionId: metricDefinitionId!,
      limit: 1,
    });
    return dataset ? observationFields(dataset) : undefined;
  }
  return undefined;
};
