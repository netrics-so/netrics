import { Card } from "@netrics/ui/components/card";
import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";
import { KeyValueList } from "@netrics/ui/components/key-value-list";
import { SplitPane } from "@netrics/ui/components/split-pane";
import { Textarea } from "@netrics/ui/components/textarea";

import { getT } from "@/lib/i18n/server";

import { GalleryGroup, GallerySection } from "../section";

/**
 * Sample data, not text: a column key without a break opportunity, so
 * the pane proves it scrolls instead of widening the page (Review Focus 1).
 */
const COLUMN = `invoice_line_item_${"amount_paid_in_cents_".repeat(12)}total`;

/**
 * SplitPane as the Data editors use it: a form at the left, a live
 * preview at the right, the divider between them. The first at an even
 * split with a form taller than its pane (it scrolls on its own); the
 * second at 35 % with the divider drawn focused. The form ends with a
 * long unbroken column key that scrolls inside its pane; the third holds
 * the same key in a plain flex item without min-w-0. Below 1020 px both stack
 * behind Edit | Preview tabs. The journeys in e2e/shell-split-pane.spec.ts
 * drag and key the first one.
 */
export async function SplitPaneSection() {
  const t = await getT("gallery.splitPane");
  const stacked = {
    label: t("tabs"),
    startLabel: t("edit"),
    endLabel: t("preview"),
  };
  const form = (
    // p-1: room for the inputs' focus halos, which the pane would cut
    // off (SplitPane's panes have no padding of their own).
    <div className="flex flex-col gap-4 p-1">
      <Field label={t("name")}>
        <Input defaultValue={t("nameValue")} />
      </Field>
      <Field label={t("expression")} description={t("expressionDescription")}>
        <Input defaultValue={t("expressionValue")} />
      </Field>
      <Field label={t("grain")}>
        <Input defaultValue={t("grainValue")} />
      </Field>
      <Field label={t("notes")}>
        <Textarea defaultValue={t("notesValue")} rows={3} />
      </Field>
      <p className="m-0 text-xs text-ink-muted">
        {t("column")} <span className="text-ink">{COLUMN}</span>
      </p>
    </div>
  );
  const preview = (
    <Card title={t("previewTitle")}>
      <KeyValueList
        items={[
          { id: "rows", term: t("rows"), value: t("rowsValue") },
          { id: "latest", term: t("latest"), value: t("latestValue") },
          { id: "checked", term: t("checked"), value: t("checkedValue") },
        ]}
      />
    </Card>
  );
  return (
    <GallerySection name="split-pane" heading={t("heading")}>
      <GalleryGroup label={t("editor")}>
        <div className="h-96">
          <SplitPane
            label={t("divider")}
            start={form}
            end={preview}
            stackedLabels={stacked}
            data-testid="gallery-split-pane-divider"
          />
        </div>
      </GalleryGroup>
      <GalleryGroup label={t("focused")}>
        <div className="h-64">
          <SplitPane
            label={t("divider")}
            start={form}
            end={preview}
            stackedLabels={stacked}
            defaultRatio={0.35}
            data-force-focus
          />
        </div>
      </GalleryGroup>
      <GalleryGroup label={t("unbroken")}>
        {/* A flex item without min-w-0, as a page might hold it: the
            long key scrolls in its pane and the page keeps its width.
            Its form pane is drawn focused: the ring inside the pane. */}
        <div className="flex h-32" data-force-pane-focus>
          <div className="flex-1">
            <SplitPane
              label={t("divider")}
              start={
                <p className="m-0 p-1 text-sm text-ink-muted">
                  {t("column")} <span className="text-ink">{COLUMN}</span>
                </p>
              }
              end={
                <p className="m-0 p-1 text-sm text-ink-muted">
                  {t("unbrokenPreview")}
                </p>
              }
              stackedLabels={stacked}
              data-testid="gallery-split-pane-unbroken"
            />
          </div>
        </div>
      </GalleryGroup>
    </GallerySection>
  );
}
