"use client";

import type { DataExpression, DataField, FieldFormat } from "@netrics/domain";
import { Button } from "@netrics/ui/components/button";
import { PageAction } from "@netrics/ui/components/page-header";
import { StatusChip } from "@netrics/ui/components/status-chip";
import { useState } from "react";

import { EditorFrame } from "@/components/data/editor/editor-frame";
import { ExpressionField } from "@/components/data/fields/expression-field";
import { FormatField } from "@/components/data/fields/format-field";
import { PreviewTable } from "@/components/data/preview-table";
import type { ExpressionDraft } from "@/lib/expression-draft";
import { useT } from "@/lib/i18n/client";

/** Twelve columns: wider than any pane, so the preview scrolls sideways. */
const FIELDS: DataField[] = [
  { id: "day", name: "Day", type: "date", nullable: false },
  { id: "country", name: "Country", type: "string", nullable: true },
  { id: "store", name: "Store", type: "string", nullable: true },
  { id: "product", name: "Product", type: "string", nullable: true },
  { id: "units", name: "Units", type: "integer", nullable: true },
  {
    id: "revenue",
    name: "Revenue",
    type: "decimal",
    nullable: true,
    unit: "EUR",
  },
  { id: "refunds", name: "Refunds", type: "decimal", nullable: true },
  { id: "share", name: "Share", type: "number", nullable: true },
  { id: "paid", name: "Paid", type: "boolean", nullable: true },
  { id: "campaign", name: "Campaign", type: "string", nullable: true },
  { id: "channel", name: "Channel", type: "string", nullable: true },
  { id: "note", name: "Note", type: "string", nullable: true },
];

/** Eighty rows, a 200-character value without spaces in the first. */
const ROWS = Array.from({ length: 80 }, (_, index) => ({
  day: `2026-${String(1 + (index % 12)).padStart(2, "0")}-${String(1 + (index % 28)).padStart(2, "0")}`,
  country: ["DE", "AT", "CH"][index % 3],
  store: index % 2 ? "App Store" : "Google Play",
  product: `Focus Pro ${1 + (index % 4)}`,
  units: 10 + index,
  revenue: `${(index * 12.5).toFixed(2)}`,
  refunds: index % 7 ? "0.00" : null,
  share: (index % 10) / 10,
  paid: index % 3 !== 0,
  campaign: index === 0 ? "x".repeat(200) : `Spring ${index % 5}`,
  channel: index % 2 ? "Search" : "Social",
  note: index % 4 ? null : "Checked",
}));

const FILTER: DataExpression = {
  kind: "call",
  fn: "and",
  args: [
    {
      kind: "call",
      fn: "in",
      args: [
        { kind: "field", fieldId: "country" },
        { kind: "literal", type: "json", value: ["DE", "AT", "CH"] },
      ],
    },
    {
      kind: "call",
      fn: "gt",
      args: [
        { kind: "field", fieldId: "revenue" },
        { kind: "literal", type: "decimal", value: "0" },
      ],
    },
  ],
};

const STEPS = [
  "Sales EU",
  "Keep rows",
  "Change types",
  "Join apps",
  "Calculate share",
  "Group by day",
  "Rename columns",
  "Remove duplicates",
];

/**
 * A preparation-like editor in the frame: steps, a filter with a list of
 * values and a number format at the left, a twelve-column preview at the
 * right. The actions write what they did, so a journey can tell they ran.
 */
export function EditorFrameDemo({ initialSplit }: { initialSplit: number }) {
  const t = useT("gallery.editorFrame");
  const [last, setLast] = useState<string | null>(null);
  const [draft, setDraft] = useState<ExpressionDraft | undefined>();
  const [format, setFormat] = useState<FieldFormat | null>({
    kind: "currency",
    decimals: 2,
  });
  const run = (label: string) => () => setLast(label);
  return (
    <EditorFrame
      title={t("title")}
      status={<StatusChip tone="neutral">{t("status")}</StatusChip>}
      description={t("description")}
      back={{ href: "/gallery", label: t("backLabel") }}
      primaryAction={
        <Button onClick={run(t("publish"))} data-testid="editor-frame-publish">
          {t("publish")}
        </Button>
      }
      actions={
        <PageAction icon="check" onClick={run(t("save"))}>
          {t("save")}
        </PageAction>
      }
      menuActions={
        <PageAction icon="refresh" onClick={run(t("history"))}>
          {t("history")}
        </PageAction>
      }
      moreLabel={t("moreActions")}
      splitKey="preparation"
      initialSplit={initialSplit}
      labels={{
        divider: t("divider"),
        panes: t("panes"),
        edit: t("edit"),
        preview: t("preview"),
      }}
      edit={
        <div className="flex min-w-0 flex-col gap-6 p-1 pe-4">
          <p
            role="status"
            data-testid="editor-frame-last"
            className="m-0 text-[13px] text-ink-muted"
          >
            {last ? t("lastAction", { action: last }) : t("noAction")}
          </p>
          <ExpressionField
            label={t("keepRows")}
            target="condition"
            fields={FIELDS}
            initial={FILTER}
            draft={draft}
            onDraftChange={setDraft}
          />
          <FormatField value={format} onChange={setFormat} />
          <section className="flex min-w-0 flex-col gap-2">
            <h2 className="m-0 text-[15px] font-semibold text-ink">
              {t("stepsTitle")}
            </h2>
            <ol className="m-0 flex list-none flex-col gap-2 p-0">
              {STEPS.map((name, index) => (
                <li
                  key={name}
                  className="rounded-card border border-line-soft px-4 py-3"
                >
                  <span className="block font-medium text-ink">
                    {t("step", { number: index + 1, name })}
                  </span>
                  <span className="block text-[13px] text-ink-muted">
                    {t("stepNote", { count: 80 - index * 3 })}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        </div>
      }
      preview={
        <div className="h-full p-1 ps-4">
          <PreviewTable fields={FIELDS} rows={ROWS} inPane />
        </div>
      }
    />
  );
}
