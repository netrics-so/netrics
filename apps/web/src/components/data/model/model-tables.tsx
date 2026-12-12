"use client";
import { Card } from "@netrics/ui/components/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@netrics/ui/components/dropdown-menu";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { IconButton } from "@netrics/ui/components/icon-button";
import { StatusChip } from "@netrics/ui/components/status-chip";
import { DatasetSelect, useDatasetOrigin } from "../fields/dataset-select";
import { tableUses } from "./model-checks";
import type { ModelEditorController } from "./use-model-editor";

/**
 * The tables the model reads: a card each, its source on a second line
 * and Remove in its menu (refused with the reason while something reads
 * it), then the searchable picker that adds one.
 */
export function ModelTables({
  editor: { t, sources, definition, change, locked },
}: {
  editor: Pick<
    ModelEditorController,
    "t" | "sources" | "definition" | "change" | "locked"
  >;
}) {
  const origin = useDatasetOrigin();
  const unchosen = sources.filter((s) => !definition.datasets.includes(s.id));
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {definition.datasets.length ? (
        <ul
          aria-label={t("modelEditor.tabs.tables")}
          className="m-0 flex list-none flex-col gap-2 p-0"
        >
          {definition.datasets.map((id) => {
            const source = sources.find((s) => s.id === id);
            const name = source?.name ?? id;
            const uses = tableUses(definition, id);
            const used =
              uses.relationships + uses.dimensions + uses.measures > 0;
            return (
              <li key={id} className="min-w-0">
                <Card
                  as="div"
                  title={name}
                  description={
                    source ? origin(source) : t("modelEditor.tableGone")
                  }
                  actions={
                    <div className="flex items-center gap-2">
                      {source ? null : (
                        <StatusChip tone="error">
                          {t("stepForm.datasetGone")}
                        </StatusChip>
                      )}
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={
                            <IconButton
                              icon="more"
                              variant="ghost"
                              label={t("modelEditor.tableActions", { name })}
                              disabled={locked}
                            />
                          }
                        />
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            tone="danger"
                            disabled={used}
                            disabledReason={
                              used ? t("modelEditor.tableInUse") : undefined
                            }
                            onClick={() =>
                              change({
                                datasets: definition.datasets.filter(
                                  (other) => other !== id,
                                ),
                              })
                            }
                          >
                            {t("modelEditor.removeTable")}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  }
                />
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState
          icon="table"
          title={t("modelEditor.noTables")}
          description={t("modelEditor.noTablesHint")}
        />
      )}
      <div className="max-w-120">
        <DatasetSelect
          label={t("modelEditor.addTable")}
          placeholder={t("modelEditor.chooseTable")}
          required={false}
          emptyLabel={t("modelEditor.noTableMatch")}
          // Combobox has no disabledReason: the reason is the line under
          // it, which also describes it.
          description={
            unchosen.length ? undefined : t("modelEditor.allTablesAdded")
          }
          disabled={locked || !unchosen.length}
          sources={unchosen}
          value={null}
          onChange={(id) => change({ datasets: [...definition.datasets, id] })}
        />
      </div>
    </div>
  );
}
