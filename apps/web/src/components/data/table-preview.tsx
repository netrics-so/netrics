"use client";

import { Actions } from "@netrics/ui/components/actions";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { useEffect, useId, useState } from "react";

import { previewData, type DataPreview, type DataSource } from "@/lib/data-api";
import { dataErrorKey } from "@/lib/data-editing";
import { useT } from "@/lib/i18n/client";

import { editorHref } from "./editor-param";
import { InPageLink } from "./in-page-link";
import { PreviewNotes } from "./preview-notes";
import { PreviewTable } from "./preview-table";

/**
 * A table's read-only preview (`?table=<id>`): its first rows in the
 * preview grid (wide tables scroll inside it), its warnings, and the way
 * on: a new preparation from it, a reference table's editor, back to the
 * tables. Looking at a table never starts a draft.
 */
export function TablePreview({
  workspaceId,
  table,
  kindLabel,
  source,
  onBack,
}: {
  workspaceId: string;
  table: DataSource;
  /** The table's kind in words ("Reference table"). */
  kindLabel: string;
  /** Its connection's name, if any. */
  source: string | null;
  onBack: () => void;
}) {
  const t = useT("data");
  const list = useT("data.list");
  const titleId = useId();
  const [preview, setPreview] = useState<DataPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const loading = preview === null && error === null;
  useEffect(() => {
    let alive = true;
    previewData(workspaceId, table.id)
      .then((value) => {
        if (alive) setPreview(value);
      })
      .catch((failure: unknown) => {
        if (alive) setError(t(`errors.${dataErrorKey(failure)}`));
      });
    return () => {
      alive = false;
    };
  }, [workspaceId, table.id, revision, t]);
  const fields = preview?.fields ?? table.fields;
  const facts = [
    kindLabel,
    source,
    table.rowCount === null
      ? null
      : list("preview.size", {
          count: table.rowCount,
          fields: fields.length,
        }),
  ].filter(Boolean);
  return (
    <section aria-labelledby={titleId} className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2
            id={titleId}
            className="m-0 text-lg font-semibold break-words text-ink"
          >
            {table.name}
          </h2>
          <p className="m-0 text-[13px] text-ink-muted">{facts.join(" · ")}</p>
        </div>
        <Actions>
          <Button variant="ghost" icon="chevron-left" onClick={onBack}>
            {list("preview.back")}
          </Button>
          {table.kind === "manual" ? (
            <Button variant="secondary" icon="pencil" asChild>
              <InPageLink
                href={editorHref(
                  workspaceId,
                  { kind: "reference", id: table.id },
                  "datasets",
                )}
              >
                {list("preview.editReference")}
              </InPageLink>
            </Button>
          ) : null}
          <Button icon="build" asChild>
            <InPageLink
              href={editorHref(
                workspaceId,
                { kind: "preparation", id: "new", sourceId: table.id },
                "datasets",
              )}
            >
              {list("preview.prepare")}
            </InPageLink>
          </Button>
        </Actions>
      </div>
      {table.aggregated ? (
        <Banner tone="info" title={t("aggregatedHint")} />
      ) : null}
      {error ? (
        <Banner
          tone="error"
          role="alert"
          title={list("preview.failed")}
          action={
            <Button
              variant="secondary"
              size="small"
              onClick={() => {
                setError(null);
                setPreview(null);
                setRevision((value) => value + 1);
              }}
            >
              {t("retry")}
            </Button>
          }
        >
          {error}
        </Banner>
      ) : null}
      <p className="m-0 text-[13px] text-ink-muted">{t("sampleHint")}</p>
      <PreviewTable
        fields={fields}
        rows={preview?.rows ?? []}
        loading={loading}
        label={t("sample")}
      />
      <PreviewNotes warnings={preview?.warnings ?? []} />
    </section>
  );
}
