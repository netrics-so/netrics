"use client";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@netrics/ui/components/tabs";
import { redoEdit, undoEdit } from "@/lib/edit-history";
import { useLocale } from "@/lib/i18n/client";
import { MODEL_TABS, type ModelTab } from "./model-checks";
import { ModelDimensions } from "./model-dimensions";
import { ModelMeasures } from "./model-measures";
import { ModelRelationships } from "./model-relationships";
import { ModelTables } from "./model-tables";
import type { ModelEditorController } from "./use-model-editor";

/**
 * The editor's left pane: the restored-inputs banner, the name with Undo
 * and Redo, then the model's parts in four tabs (Tables, Relationships,
 * Measures, Dimensions), each with its count and an error mark while it
 * holds something to fix. Every tab stays mounted (hidden when not
 * chosen), so its input and focus survive a switch, and a field the
 * browser finds invalid can show its own tab (`valid`).
 */
export function ModelPane({ editor }: { editor: ModelEditorController }) {
  const {
    t,
    nameId,
    parts: { fieldsRef, tab, setTab },
    record,
    name,
    setName,
    definition,
    edits,
    busy,
    locked,
    dirty,
    problems,
    stepHistory,
    restore,
  } = editor;
  const number = new Intl.NumberFormat(useLocale());
  const counts: Record<ModelTab, number> = {
    tables: definition.datasets.length,
    relationships: definition.relationships.length,
    measures: definition.measures.length,
    dimensions: definition.dimensions.length,
  };
  return (
    <div ref={fieldsRef} className="flex min-w-0 flex-col gap-5 p-1 pb-6">
      {record?.restoredFromVersion ? (
        <Banner
          tone="info"
          title={t("restoredInputs", { version: record.restoredFromVersion })}
          action={
            <Button
              variant="secondary"
              size="small"
              disabled={locked || dirty}
              disabledReason={dirty ? t("historyUnsaved") : undefined}
              onClick={() => void restore()}
            >
              {t("adoptLatestInputs")}
            </Button>
          }
        />
      ) : null}
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-60 phone:max-w-120">
          <Field label={t("modelName")}>
            <Input
              id={nameId}
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={!!busy}
            />
          </Field>
        </div>
        <div className="flex items-center gap-1">
          {(
            [
              ["undo", undoEdit, edits.past.length],
              ["redo", redoEdit, edits.future.length],
            ] as const
          ).map(([key, step, available]) => (
            <Button
              key={key}
              variant="ghost"
              size="small"
              disabled={!available || locked}
              disabledReason={
                locked
                  ? undefined
                  : !available
                    ? t(
                        key === "undo"
                          ? "modelEditor.nothingToUndo"
                          : "modelEditor.nothingToRedo",
                      )
                    : undefined
              }
              onClick={() => stepHistory(step)}
            >
              {t(key)}
            </Button>
          ))}
        </div>
      </div>
      <Tabs value={tab} onValueChange={(value) => setTab(value as ModelTab)}>
        <TabsList aria-label={t("modelEditor.parts")}>
          {MODEL_TABS.map((key) => (
            <TabsTrigger
              key={key}
              value={key}
              count={counts[key] ? number.format(counts[key]) : undefined}
              problem={problems.has(key) ? t("modelEditor.problem") : undefined}
            >
              {t(`modelEditor.tabs.${key}`)}
            </TabsTrigger>
          ))}
        </TabsList>
        {/* The parts wait while something runs or the input versions
              are not there (yet); the tabs still switch. */}
        <fieldset disabled={locked} className="m-0 min-w-0 border-0 p-0">
          <TabsContent value="tables" keepMounted data-model-tab="tables">
            <ModelTables editor={editor} />
          </TabsContent>
          <TabsContent
            value="relationships"
            keepMounted
            data-model-tab="relationships"
          >
            <ModelRelationships editor={editor} />
          </TabsContent>
          <TabsContent value="measures" keepMounted data-model-tab="measures">
            <ModelMeasures editor={editor} />
          </TabsContent>
          <TabsContent
            value="dimensions"
            keepMounted
            data-model-tab="dimensions"
          >
            <ModelDimensions editor={editor} />
          </TabsContent>
        </fieldset>
      </Tabs>
    </div>
  );
}
