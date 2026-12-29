"use client";

import { Button } from "@netrics/ui/components/button";
import { Modal } from "@netrics/ui/components/modal";
import { TextLink } from "@netrics/ui/components/text-link";
import Link from "next/link";

import { ApiError } from "@/lib/api";
import { dashboardHref } from "@/lib/build-links";
import { useT } from "@/lib/i18n/client";

/** A dashboard that still shows the theme. */
export type ThemeUser = { id: string; name: string };

/**
 * The dashboards a refused delete names (409 `theme_in_use`), or null for
 * any other failure (one without names is told as an error notice).
 */
export function inUseBy(cause: unknown): ThemeUser[] | null {
  if (!(cause instanceof ApiError) || cause.code !== "theme_in_use")
    return null;
  const users = cause.details.dashboards?.map(({ id, name }) => ({
    id,
    name,
  }));
  return users?.length ? users : null;
}

/**
 * Delete of a theme that dashboards still show, refused by the server
 * (409 `theme_in_use`, with the dashboards): told, not asked (spec
 * "Themes"). Built on Modal directly, with one button, Close; a
 * confirmation (useConfirmation) always has a confirm button, and there
 * is nothing to confirm. Each dashboard is named as a link to it in the
 * Studio, where its theme is changed.
 */
export function ThemeInUseModal({
  workspaceId,
  open,
  themeName,
  dashboards,
  onOpenChange,
}: {
  workspaceId: string;
  open: boolean;
  themeName: string;
  dashboards: readonly ThemeUser[];
  onOpenChange: (open: boolean) => void;
}) {
  const t = useT("themes.editor");
  const common = useT("common");
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      icon="palette"
      title={t("inUseTitle", { name: themeName })}
      description={t("inUseText", { count: dashboards.length })}
      footer={
        <Button variant="secondary" onClick={() => onOpenChange(false)}>
          {common("close")}
        </Button>
      }
    >
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {dashboards.map((dashboard) => (
          <li key={dashboard.id} className="min-w-0 break-words">
            <TextLink asChild>
              <Link href={`${dashboardHref(workspaceId, dashboard.id)}/studio`}>
                {dashboard.name}
              </Link>
            </TextLink>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
