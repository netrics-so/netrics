"use client";
import type { PreparationNode } from "@netrics/domain";
import type { DataSource } from "@/lib/data-api";
import type { WebTranslator } from "@/lib/i18n/catalogs";

/** The inputs an append or a join can read: earlier steps and datasets. */
export function renderInputOptions({
  inputNodes,
  nodeName,
  sources,
  t,
}: {
  inputNodes: PreparationNode[];
  nodeName: (node: PreparationNode) => string;
  sources: DataSource[];
  t: WebTranslator<"data">;
}) {
  return (
    <>
      <option value="">{t("choose")}</option>
      {inputNodes.map((node, index) => (
        <option key={"step:" + node.id} value={"step:" + node.id}>
          {t("stepInput", { number: index + 1, name: nodeName(node) })}
        </option>
      ))}
      {sources.map((source) => (
        <option key={"dataset:" + source.id} value={"dataset:" + source.id}>
          {t("datasetInput", { name: source.name })}
        </option>
      ))}
    </>
  );
}
