import { z } from "zod";
import {
  dataSourcesResponseSchema,
  dataHistoryResponseSchema,
  dataPreviewResponseSchema,
  preparationListResponseSchema,
  preparationResponseSchema,
  preparationPreviewResponseSchema,
  modelListResponseSchema,
  modelResponseSchema,
  modelQueryResponseSchema,
  manualDatasetResponseSchema,
  dataSourceViewSchema,
  preparationViewSchema,
  modelViewSchema,
  dataImpactResponseSchema,
  storeTemplateInstallListSchema,
} from "@netrics/contracts";
import type {
  DataImpact,
  ProjectFilterQuery,
  StoreTemplateInstallList,
} from "@netrics/contracts";
import type {
  PreparationGraph,
  SemanticModelDefinition,
  ModelQuery,
} from "@netrics/domain";
import { browserSend, ApiError, readError } from "./api";
import { referenceRecordPages } from "./data-editing";
import { apiFetch } from "./api-fetch";
import { randomUuid } from "./uuid";
import { projectQueryString } from "./project-scope";

export type DataSource = z.infer<typeof dataSourceViewSchema>;
export type PreparationDraft = z.infer<typeof preparationViewSchema>;
export type ModelDraft = z.infer<typeof modelViewSchema>;
export type DataPreview = z.infer<typeof dataPreviewResponseSchema>;
export type ModelResult = z.infer<typeof modelQueryResponseSchema>;
export type DataWorkspace = {
  sources: DataSource[];
  preparations: PreparationDraft[];
  models: ModelDraft[];
  /**
   * Store-template installs (11E): an update offered or in progress shows
   * in data settings, with marks on the records it changes.
   */
  storeUpdates?: (StoreTemplateInstallList["installs"][number] & {
    template?: "developer";
  })[];
};
const base = (workspaceId: string) => `/v1/workspaces/${workspaceId}/data`;
async function read<T>(
  schema: z.ZodType<T>,
  path: string,
  forwarded?: Headers,
): Promise<T> {
  if (forwarded === undefined) return browserSend(schema, "GET", path);
  const response = await apiFetch(path, { headers: forwarded });
  if (!response.ok)
    throw new ApiError(response.status, "data_operation_failed");
  return schema.parse(await response.json());
}
/** Datasets, preparations and models; all, or those of a project scope. */
export async function getDataWorkspace(
  workspaceId: string,
  forwarded?: Headers,
  query?: ProjectFilterQuery,
): Promise<DataWorkspace> {
  const filter = projectQueryString(query);
  const [sources, preparations, models, storeUpdates] = await Promise.all([
    read(
      dataSourcesResponseSchema,
      base(workspaceId) + "/sources" + filter,
      forwarded,
    ),
    read(
      preparationListResponseSchema,
      base(workspaceId) + "/preparations" + filter,
      forwarded,
    ),
    read(
      modelListResponseSchema,
      base(workspaceId) + "/models" + filter,
      forwarded,
    ),
    // An extra: data settings work without it. Both templates' installs
    // (#876), the Developer Portfolio's marked with its template.
    Promise.all(
      (["stores", "developer"] as const).map((template) =>
        read(
          storeTemplateInstallListSchema,
          `/v1/workspaces/${workspaceId}/dashboard-templates/${template}/installs`,
          forwarded,
        ).then(
          ({ installs }) =>
            installs.map((install) =>
              template === "developer"
                ? { ...install, template: "developer" as const }
                : install,
            ),
          () => [],
        ),
      ),
    ).then((lists) => lists.flat()),
  ]);
  return { ...sources, ...preparations, ...models, storeUpdates };
}
/** One model by id, whatever its project; null when it is gone. */
export async function getModel(
  workspaceId: string,
  id: string,
  forwarded?: Headers,
): Promise<ModelDraft | null> {
  try {
    return (
      await read(
        modelResponseSchema,
        base(workspaceId) + "/models/" + encodeURIComponent(id),
        forwarded,
      )
    ).model;
  } catch (failure) {
    if (failure instanceof ApiError && failure.status === 404) return null;
    throw failure;
  }
}
/**
 * A saved model or preparation as the server has it now (a save conflict
 * loads it, and saves over it naming its version, #1207); refused as not
 * found when it is gone.
 */
export async function currentDraft<K extends "model" | "preparation">(
  workspaceId: string,
  kind: K,
  id: string,
): Promise<K extends "model" ? ModelDraft : PreparationDraft> {
  const found =
    kind === "model"
      ? await getModel(workspaceId, id)
      : await getPreparation(workspaceId, id);
  if (!found) throw new ApiError(404, `data_${kind}_not_found`);
  return found as K extends "model" ? ModelDraft : PreparationDraft;
}
/** One preparation by id, whatever its project; null when it is gone. */
export async function getPreparation(
  workspaceId: string,
  id: string,
  forwarded?: Headers,
): Promise<PreparationDraft | null> {
  try {
    return (
      await read(
        preparationResponseSchema,
        base(workspaceId) + "/preparations/" + encodeURIComponent(id),
        forwarded,
      )
    ).preparation;
  } catch (failure) {
    if (failure instanceof ApiError && failure.status === 404) return null;
    throw failure;
  }
}
/** The datasets alone, e.g. for the editors' source picker (#573). */
export async function getDataSources(
  workspaceId: string,
  forwarded?: Headers,
  query?: ProjectFilterQuery,
): Promise<DataSource[]> {
  const { sources } = await read(
    dataSourcesResponseSchema,
    base(workspaceId) + "/sources" + projectQueryString(query),
    forwarded,
  );
  return sources;
}
/** One connection's datasets alone, for its page (#834 review). */
export async function getConnectionDataSources(
  workspaceId: string,
  connectionId: string,
  forwarded?: Headers,
): Promise<DataSource[]> {
  const { sources } = await read(
    dataSourcesResponseSchema,
    base(workspaceId) +
      "/sources?connection=" +
      encodeURIComponent(connectionId),
    forwarded,
  );
  return sources;
}
/** Moves a preparation or model to a project, or to none; no new draft. */
export function setDataProject(
  workspaceId: string,
  kind: "preparations" | "models",
  id: string,
  projectId: string | null,
): Promise<{ projectId: string | null }> {
  return kind === "preparations"
    ? browserSend(
        preparationResponseSchema,
        "PUT",
        base(workspaceId) + `/preparations/${id}/project`,
        { projectId },
      ).then((response) => response.preparation)
    : browserSend(
        modelResponseSchema,
        "PUT",
        base(workspaceId) + `/models/${id}/project`,
        { projectId },
      ).then((response) => response.model);
}
/**
 * Deletes a preparation or model with its versions and drafts (#671).
 * Throws ApiError "data_in_use" (409) with `details.usedBy` naming what
 * still uses it.
 */
export async function deleteDataItem(
  workspaceId: string,
  kind: "preparations" | "models",
  id: string,
): Promise<void> {
  const response = await fetch(
    base(workspaceId) + `/${kind}/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );
  if (!response.ok) throw await readError(response);
}
export const previewData = (
  workspaceId: string,
  sourceId: string,
  preparationDraft?: { id: string; version: number },
) =>
  browserSend(
    dataPreviewResponseSchema,
    "POST",
    base(workspaceId) + "/preview",
    { sourceId, ...(preparationDraft ? { preparationDraft } : {}) },
  );
export const previewPreparation = (
  workspaceId: string,
  graph: PreparationGraph,
  draft?: { id: string; version: number },
  /** The sample page (#950) and a signal that cancels a superseded preview. */
  options: { offset?: number; signal?: AbortSignal } = {},
) =>
  browserSend(
    preparationPreviewResponseSchema,
    "POST",
    base(workspaceId) + "/preparations/preview",
    {
      graph,
      ...(draft ? { draft } : {}),
      ...(options.offset ? { offset: options.offset } : {}),
    },
    options.signal ? { signal: options.signal } : undefined,
  );
export const savePreparation = (
  workspaceId: string,
  draft: {
    name: string;
    graph: PreparationGraph;
    version?: number;
    adoptLatestInputs?: boolean;
    /** The project a new item starts in (#573); ignored for drafts. */
    projectId?: string | null;
  },
  id?: string,
) =>
  browserSend(
    preparationResponseSchema,
    id ? "PUT" : "POST",
    base(workspaceId) + "/preparations" + (id ? "/" + id : ""),
    draft,
  );
export const publishPreparation = (
  workspaceId: string,
  id: string,
  version: number,
) =>
  browserSend(
    preparationResponseSchema,
    "POST",
    base(workspaceId) + `/preparations/${id}/publish`,
    { version },
  );
/**
 * What depends on a preparation, a model or some of its measures, for the
 * publish confirmation (11C). Workspace-wide, whatever project is active.
 */
export const readDataImpact = (
  workspaceId: string,
  target: { kind: "preparation" | "model"; id: string; measureIds?: string[] },
): Promise<DataImpact> =>
  browserSend(
    dataImpactResponseSchema,
    "GET",
    base(workspaceId) +
      `/${target.kind === "preparation" ? "preparations" : "models"}/${target.id}/impact` +
      (target.kind === "model" && target.measureIds?.length
        ? "?" +
          new URLSearchParams(
            target.measureIds.map((id) => ["measureId", id]),
          ).toString()
        : ""),
  );
export const saveModel = (
  workspaceId: string,
  draft: {
    name: string;
    definition: SemanticModelDefinition;
    version?: number;
    adoptLatestInputs?: boolean;
    /** The project a new item starts in (#573); ignored for drafts. */
    projectId?: string | null;
  },
  id?: string,
) =>
  browserSend(
    modelResponseSchema,
    id ? "PUT" : "POST",
    base(workspaceId) + "/models" + (id ? "/" + id : ""),
    draft,
  );
export const publishModel = (
  workspaceId: string,
  id: string,
  version: number,
) =>
  browserSend(
    modelResponseSchema,
    "POST",
    base(workspaceId) + `/models/${id}/publish`,
    { version },
  );
export const previewModelDefinition = (
  workspaceId: string,
  definition: SemanticModelDefinition,
  query: Omit<ModelQuery, "now">,
  draft?: { id: string; version: number },
) =>
  browserSend(
    modelQueryResponseSchema,
    "POST",
    base(workspaceId) + "/models/preview",
    { definition, query, ...(draft ? { draft } : {}) },
  );
export const saveReference = (
  workspaceId: string,
  input: unknown,
  id?: string,
) =>
  browserSend(
    manualDatasetResponseSchema,
    id ? "PUT" : "POST",
    base(workspaceId) + "/manual" + (id ? "/" + id : ""),
    input,
  );

export type ReferenceTable = {
  datasetId: string;
  definition: import("@netrics/contracts").SourceDatasetDefinition;
  generationId: string | null;
  records: Array<{ values: Record<string, unknown>; deleted?: boolean }>;
};
export async function readReference(
  workspaceId: string,
  datasetId: string,
  onProgress?: (loaded: number, total: number) => void,
  signal?: AbortSignal,
): Promise<ReferenceTable> {
  const { manualDatasetReadResponseSchema } =
    await import("@netrics/contracts");
  let result: ReferenceTable | undefined,
    offset = 0;
  for (;;) {
    const page = await browserSend(
      manualDatasetReadResponseSchema,
      "POST",
      base(workspaceId) + `/manual/${datasetId}/read`,
      {
        offset,
        ...(result?.generationId ? { generationId: result.generationId } : {}),
      },
      { signal },
    );
    if (result && result.generationId !== page.generationId)
      throw new ApiError(409, "version_conflict");
    result ??= {
      datasetId,
      definition: page.definition,
      generationId: page.generationId,
      records: [],
    };
    result.records.push(...page.records);
    offset += page.records.length;
    onProgress?.(offset, page.total);
    if (offset >= page.total) return result;
    if (!page.records.length)
      throw new ApiError(409, "data_snapshot_unavailable");
  }
}
/**
 * The generation a reference table's save must name now (someone else may
 * have saved since, #1207): one row's read is enough to learn it.
 */
export async function readReferenceGeneration(
  workspaceId: string,
  datasetId: string,
): Promise<string | null> {
  const { manualDatasetReadResponseSchema } =
    await import("@netrics/contracts");
  return (
    await browserSend(
      manualDatasetReadResponseSchema,
      "POST",
      base(workspaceId) + `/manual/${datasetId}/read`,
      { offset: 0, limit: 1 },
    )
  ).generationId;
}
export async function saveReferencePages(
  workspaceId: string,
  input: {
    definition: ReferenceTable["definition"];
    records: ReferenceTable["records"];
    datasetId?: string;
    generationId?: string | null;
  },
  onProgress?: (saved: number, total: number) => void,
) {
  const { manualDatasetPageResponseSchema } =
    await import("@netrics/contracts");
  const refreshId = randomUuid();
  let offset = 0,
    page = 0,
    datasetId = input.datasetId;
  for (const records of referenceRecordPages(input.records)) {
    const complete = offset + records.length >= input.records.length;
    const result = await browserSend(
      manualDatasetPageResponseSchema,
      "POST",
      base(workspaceId) + "/manual/pages",
      {
        ...(datasetId ? { datasetId } : {}),
        generationId: input.generationId ?? null,
        definition: input.definition,
        refreshId,
        page,
        complete,
        records,
      },
    );
    datasetId = result.datasetId;
    offset += records.length;
    page++;
    onProgress?.(offset, input.records.length);
    if (complete) return result;
  }
  throw new ApiError(503, "data_operation_failed");
}

export type DefinitionHistory = z.infer<typeof dataHistoryResponseSchema>;
export const readDefinitionHistory = (
  workspaceId: string,
  kind: "preparations" | "models",
  id: string,
  beforeVersion?: number,
  limit?: number,
) => {
  const query = new URLSearchParams();
  if (beforeVersion) query.set("beforeVersion", String(beforeVersion));
  if (limit) query.set("limit", String(limit));
  const search = query.toString();
  return read(
    dataHistoryResponseSchema,
    base(workspaceId) + `/${kind}/${id}/history` + (search ? `?${search}` : ""),
  );
};
export const restorePreparation = (
  workspaceId: string,
  id: string,
  version: number,
  publishedVersion: number,
) =>
  browserSend(
    preparationResponseSchema,
    "POST",
    base(workspaceId) + `/preparations/${id}/restore`,
    { version, publishedVersion },
  );
export const restoreModel = (
  workspaceId: string,
  id: string,
  version: number,
  publishedVersion: number,
) =>
  browserSend(
    modelResponseSchema,
    "POST",
    base(workspaceId) + `/models/${id}/restore`,
    { version, publishedVersion },
  );

export const readDraftInputs = (
  workspaceId: string,
  kind: "preparations" | "models",
  id: string,
  version: number,
) =>
  read(
    dataSourcesResponseSchema,
    base(workspaceId) + `/${kind}/${id}/inputs?version=${version}`,
  );
