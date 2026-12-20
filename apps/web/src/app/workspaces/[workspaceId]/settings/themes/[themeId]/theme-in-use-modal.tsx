"use client";

import { Button } from "@netrics/ui/components/button";
import { Modal } from "@netrics/ui/components/modal";

import { ApiError } from "@/lib/api";
import { useLocale, useT } from "@/lib/i18n/client";

/**
 * The dashboards a refused delete names (409 `theme_in_use`), or null for
 * any other failure (one without names is told as an error notice).
 */
export function inUseBy(cause: unknown): string[] | null {
  if (!(cause instanceof ApiError) || cause.code !== "theme_in_use")
    return null;
  const names = cause.details.dashboards?.map((dashboard) => dashboard.name);
  return names?.length ? names : null;
}

/**
 * Delete of a theme that dashboards still show, refused by the server
 * (409 `theme_in_use`, with the dashboards): told, not asked (spec
 * "Themes"). Built on Modal directly, with one button, Close; a
 * confirmation (useConfirmation) always has a confirm button, and there
 * is nothing to confirm. The dashboards are named in the reader's
 * language's list ("Lobby and Sales use it").
 */
export function ThemeInUseModal({
  open,
  themeName,
  dashboards,
  onOpenChange,
}: {
  open: boolean;
  themeName: string;
  dashboards: readonly string[];
  onOpenChange: (open: boolean) => void;
}) {
  const t = useT("themes.editor");
  const common = useT("common");
  const locale = useLocale();
  const names = new Intl.ListFormat(locale, { type: "conjunction" }).format(
    dashboards,
  );
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      icon="palette"
      title={t("inUseTitle", { name: themeName })}
      description={t("inUseText", { count: dashboards.length, names })}
      footer={
        <Button variant="secondary" onClick={() => onOpenChange(false)}>
          {common("close")}
        </Button>
      }
    />
  );
}
