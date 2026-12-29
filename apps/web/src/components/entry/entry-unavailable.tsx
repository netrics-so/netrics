"use client";

import type { ReactElement } from "react";

import { Button } from "@netrics/ui/components/button";
import { PageState } from "@netrics/ui/components/page-state";

import { useT } from "@/lib/i18n/client";

/**
 * An entry page whose server render could not reach the API (spec "The
 * entry frame", its states): the error state in place of the block, with
 * "Try again", a full load of the same page (`retryHref`, from
 * entry-links). Rendered on the server like the rest of the page; no
 * state of its own.
 *
 * The same words wherever a page cannot check the session because the
 * API cannot be reached (#1500): a workspace page (the workspace layout,
 * in the site frame) and the pairing page, each with its own address as
 * `retryHref`. Nothing of the API's address or of the failure is shown.
 */
export function EntryUnavailable({
  retryHref,
}: {
  retryHref: string;
}): ReactElement {
  const t = useT("entryUnavailable");
  const common = useT("common");
  return (
    <PageState
      kind="error"
      headingLevel={1}
      title={t("title")}
      description={t("description")}
      action={
        <Button icon="refresh" asChild>
          <a href={retryHref}>{common("retry")}</a>
        </Button>
      }
      data-testid="entry-unavailable"
    />
  );
}
