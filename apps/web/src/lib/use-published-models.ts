import type { PublishedModelCatalog } from "@netrics/contracts";

type CatalogModel = PublishedModelCatalog["models"][number];

/**
 * The models a picker offers (#573): those in the picker scope, plus the
 * ones `keep` names (already bound), so an existing binding to a model of
 * an archived or other project still reads its measures.
 */
export function pickableModels(
  all: readonly CatalogModel[],
  inScope: ReadonlySet<string>,
  keep: ReadonlySet<string>,
): CatalogModel[] {
  return all.filter(
    (model) => inScope.has(model.modelId) || keep.has(model.modelId),
  );
}
