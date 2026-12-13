"use client";
import { useRef, useState } from "react";
import type { DataField, SemanticModelDefinition } from "@netrics/domain";
import { unsendableRelationship, type ModelTab } from "./model-checks";
import { unsendableItem, type ItemRef } from "./model-items";

/**
 * The measure or dimension whose flyout is open: an existing one (`id`),
 * or a new one (`id` null), started empty or as a copy of `copyOf`.
 * `checked`: Save, Preview or Publish stopped at it, so its fields say
 * what is wrong from the start.
 */
export type OpenItem = {
  kind: ItemRef["kind"];
  id: string | null;
  copyOf?: string;
  checked?: boolean;
};

/**
 * Where the editor shows what: the left pane's tab, the pane in front
 * below 1020 px, the relationship whose form is open under its row (and
 * the one whose missing keys are marked), and the measure or dimension
 * whose flyout is open. `valid` is the one check before Save, Preview
 * and Publish: it brings the first part that cannot be sent into view
 * (`reveal`), else the first field the browser finds invalid.
 */
export function useModelParts(initialTab: () => ModelTab) {
  const fieldsRef = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<ModelTab>(initialTab);
  // Below 1020 px, the pane shown: a problem brings the model forward.
  const [pane, setPane] = useState<"edit" | "preview">("edit");
  const [openRelationship, setOpenRelationship] = useState<string | null>(null);
  const [checkedRelationship, setCheckedRelationship] = useState<string | null>(
    null,
  );
  const [item, setItem] = useState<OpenItem | null>(null);
  // Input typed in the open flyout and not applied yet: unsaved work, so
  // browser Back, reload and links ask, as for the model's own changes.
  const [itemDirty, setItemDirty] = useState(false);
  /**
   * Whether the draft can be sent: a relationship that cannot opens on its
   * tab, its key marked and focused; a measure or dimension that cannot
   * opens in its flyout, its field marked and focused; the model's pane
   * comes to the front. Else the first field the browser finds invalid.
   */
  function valid(
    definition: SemanticModelDefinition,
    fieldsFor: (datasetId: string) => DataField[],
    known: ReadonlySet<string>,
    sending: "save" | "query" = "query",
  ) {
    const broken = unsendableRelationship(definition, fieldsFor, sending);
    if (broken) {
      setPane("edit");
      setTab("relationships");
      setOpenRelationship(broken.id);
      setCheckedRelationship(broken.id);
      requestAnimationFrame(() =>
        fieldsRef.current
          ?.querySelector<HTMLElement>(
            `[data-relationship="${broken.id}"] [aria-invalid="true"]`,
          )
          ?.focus(),
      );
      return false;
    }
    const part = unsendableItem(definition, fieldsFor, known, sending);
    if (part) {
      setPane("edit");
      setTab(part.kind === "measure" ? "measures" : "dimensions");
      // The flyout focuses its first marked field as it opens.
      setItem({ kind: part.kind, id: part.id, checked: true });
      return false;
    }
    const input = fieldsRef.current?.querySelector<
      HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
    >("input:invalid,select:invalid,textarea:invalid");
    if (!input) return true;
    setPane("edit");
    const panel = input.closest<HTMLElement>("[data-model-tab]");
    const owner = panel?.dataset.modelTab as ModelTab | undefined;
    if (owner && owner !== tab) {
      setTab(owner);
      requestAnimationFrame(() => input.reportValidity());
    } else input.reportValidity();
    return false;
  }
  return {
    fieldsRef,
    tab,
    setTab,
    pane,
    setPane,
    openRelationship,
    setOpenRelationship,
    checkedRelationship,
    item,
    setItem,
    itemDirty,
    setItemDirty,
    valid,
  };
}

export type ModelParts = ReturnType<typeof useModelParts>;
