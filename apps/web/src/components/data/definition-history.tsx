"use client";

import { Actions } from "@netrics/ui/components/actions";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Spinner } from "@netrics/ui/components/spinner";
import { useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import {
  readDefinitionHistory,
  type DefinitionHistory as History,
} from "@/lib/data-api";
import { dataErrorKey } from "@/lib/data-editing";
import { useLocale, useT } from "@/lib/i18n/client";
import { useViewerTimeZone } from "@/lib/viewer-time-zone";

/** When a version was published, in the viewer's zone (#749). */
export function PublicationTime({ at }: { at: string }) {
  const locale = useLocale();
  const timeZone = useViewerTimeZone();
  return (
    <time dateTime={at}>
      {new Date(at).toLocaleString(locale, { timeZone })}
    </time>
  );
}

/**
 * A preparation's or model's published versions, inside its editor: each
 * can be restored as the draft, and a draft restored from an old version
 * can take the latest published inputs. Opened by its toggle, or by the
 * list's History item (`&history=1` in the editor's URL), which also
 * brings it into view with the focus on its toggle.
 */
export function DefinitionHistory({
  workspaceId,
  kind,
  id,
  publishedVersion,
  restoredFromVersion,
  disabled,
  unsaved,
  onRestore,
  onAdoptLatest,
  embedded = false,
}: {
  workspaceId: string;
  kind: "preparations" | "models";
  id: string;
  publishedVersion: number | null;
  restoredFromVersion?: number | null;
  disabled: boolean;
  unsaved: boolean;
  onRestore: (version: number) => Promise<void>;
  onAdoptLatest: () => Promise<void>;
  /**
   * Inside a layer of its own (the preparation editor's History flyout):
   * always open, without its toggle; the restored-inputs line is the
   * editor's.
   */
  embedded?: boolean;
}) {
  const t = useT("data");
  const asked = useSearchParams()?.get("history") === "1";
  const [open, setOpen] = useState(asked || embedded);
  const [page, setPage] = useState<History | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sequence = useRef(0);
  const toggle = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  async function load(beforeVersion?: number) {
    const request = ++sequence.current;
    setLoading(true);
    setError(null);
    try {
      const next = await readDefinitionHistory(
        workspaceId,
        kind,
        id,
        beforeVersion,
      );
      if (request === sequence.current) setPage(next);
    } catch (failure) {
      if (request === sequence.current)
        setError(t(`errors.${dataErrorKey(failure)}`));
    } finally {
      if (request === sequence.current) setLoading(false);
    }
  }
  useEffect(() => {
    if (open) void load();
    return () => {
      sequence.current++;
    };
    // Reload the first page when the active publication changes.
  }, [open, publishedVersion, id]);
  // Asked for from the list: in view, with the focus on its toggle.
  useEffect(() => {
    if (!asked || embedded) return;
    toggle.current?.scrollIntoView({ block: "center" });
    toggle.current?.focus({ preventScroll: true });
  }, [asked]);
  const locked = disabled || unsaved;
  return (
    <section className="flex flex-col gap-3" aria-label={t("versionHistory")}>
      {restoredFromVersion && !embedded ? (
        <div className="flex flex-col items-start gap-2">
          <p className="m-0 text-[13px] text-ink-muted">
            {t("restoredInputs", { version: restoredFromVersion })}
          </p>
          <Button
            variant="secondary"
            size="small"
            disabled={locked}
            disabledReason={unsaved ? t("historyUnsaved") : undefined}
            onClick={() => void onAdoptLatest()}
          >
            {t("adoptLatestInputs")}
          </Button>
        </div>
      ) : null}
      {embedded ? null : (
        <div>
          <Button
            ref={toggle}
            variant="ghost"
            size="small"
            icon={open ? "chevron-down" : "chevron-right"}
            aria-expanded={open}
            aria-controls={open ? panelId : undefined}
            onClick={() => setOpen(!open)}
          >
            {t("versionHistory")}
          </Button>
        </div>
      )}
      {open ? (
        <div id={panelId} className="flex flex-col gap-3">
          <p className="m-0 text-[13px] text-ink-muted">{t("historyHint")}</p>
          {unsaved ? (
            <p className="m-0 text-[13px] text-ink-muted">
              {t("historyUnsaved")}
            </p>
          ) : null}
          {loading ? (
            <div className="flex items-center gap-2 text-[13px] text-ink-muted">
              <Spinner label={t("historyLoading")} />
              <span role="status">{t("historyLoading")}</span>
            </div>
          ) : null}
          {error ? (
            <Banner
              tone="error"
              role="alert"
              title={error}
              action={
                <Button
                  variant="secondary"
                  size="small"
                  onClick={() => void load()}
                >
                  {t("retry")}
                </Button>
              }
            />
          ) : null}
          {page && !loading ? (
            <>
              {!page.versions.length ? (
                <p className="m-0 text-[13px] text-ink-muted">
                  {t("historyEmpty")}
                </p>
              ) : (
                <ul className="m-0 flex list-none flex-col divide-y divide-line-soft rounded-card p-0 ring-1 ring-line ring-inset">
                  {page.versions.map((publication) => (
                    <li
                      key={publication.version}
                      className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-3"
                    >
                      <div className="min-w-0">
                        <p className="m-0 font-semibold text-ink">
                          {t("historyVersion", {
                            version: publication.version,
                          })}
                          {publication.active ? (
                            <span className="font-normal text-ink-muted">
                              {" · "}
                              {t("historyActive")}
                            </span>
                          ) : null}
                        </p>
                        <p className="m-0 text-[13px] text-ink-muted">
                          <PublicationTime at={publication.createdAt} />
                        </p>
                      </div>
                      <Button
                        variant="secondary"
                        size="small"
                        disabled={locked}
                        disabledReason={
                          unsaved ? t("historyUnsaved") : undefined
                        }
                        onClick={() => void onRestore(publication.version)}
                      >
                        {t("restoreDraft")}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              <Actions>
                <Button
                  variant="secondary"
                  size="small"
                  disabled={
                    disabled || page.versions[0]?.version === publishedVersion
                  }
                  onClick={() => void load()}
                >
                  {t("historyNewest")}
                </Button>
                <Button
                  variant="secondary"
                  size="small"
                  disabled={disabled || !page.nextBeforeVersion}
                  onClick={() => void load(page.nextBeforeVersion!)}
                >
                  {t("historyOlder")}
                </Button>
              </Actions>
            </>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
