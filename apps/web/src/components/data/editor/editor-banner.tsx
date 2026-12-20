"use client";
import type { ReactNode } from "react";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { dataErrorKey } from "@/lib/data-editing";
import type { WebTranslator } from "@/lib/i18n/catalogs";

/**
 * A draft editor's one banner: a save conflict's choice (#1207), else the
 * input versions' failure (with Try again), else what failed last, else the editor's own failure (a
 * preparation's failed step), else the input versions while they load.
 */
export function draftBanner({
  t,
  inputs,
  error,
  failure,
  conflict,
}: {
  t: WebTranslator<"data">;
  /** The save conflict's Banner (useDraftRecord's `conflict.banner`). */
  conflict?: ReactNode;
  /** The input versions (useDraftSources). */
  inputs: { loading: boolean; error: unknown; retry: () => void };
  /** What failed last (useDraftRecord's error). */
  error: string | null;
  /** The editor's own failure, after `error`. */
  failure?: string | null;
}): ReactNode {
  return conflict ? (
    conflict
  ) : inputs.error ? (
    <Banner
      tone="error"
      role="alert"
      title={t(`errors.${dataErrorKey(inputs.error)}`)}
      action={
        <Button variant="secondary" size="small" onClick={inputs.retry}>
          {t("retry")}
        </Button>
      }
    />
  ) : error ? (
    <Banner tone="error" role="alert" title={error} />
  ) : failure ? (
    <Banner tone="error" role="alert" title={failure} />
  ) : inputs.loading ? (
    <Banner tone="info" role="status" title={t("loadingInputVersions")} />
  ) : null;
}

/**
 * EditorFrame's `banner`: the host's banner about the item (a delete it
 * refused) above the editor's own, either alone, or nothing.
 */
export function editorBanner(
  host: ReactNode | undefined,
  own: ReactNode,
): ReactNode {
  return host && own ? (
    <>
      {host}
      {own}
    </>
  ) : (
    (host ?? own)
  );
}
