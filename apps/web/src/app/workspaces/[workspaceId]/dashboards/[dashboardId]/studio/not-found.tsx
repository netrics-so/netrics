"use client";

import { Button } from "@netrics/ui/components/button";
import { PageState } from "@netrics/ui/components/page-state";
import Link from "next/link";
import { useParams } from "next/navigation";

import { dashboardsHref } from "@/lib/build-links";
import { useT } from "@/lib/i18n/client";

/**
 * An unknown dashboard in the Studio (spec "States", the Studio's half of
 * #1390): `(editor)/layout.tsx` calls `notFound()` before anything
 * streams, so this answers with 404 inside the workspace shell. The same
 * page for a dashboard of another workspace: nothing says it exists. TV
 * mode keeps the app's bare not-found (a wall shows no chrome).
 */
export default function StudioNotFound() {
  const t = useT("studio.states");
  const { workspaceId } = useParams<{ workspaceId: string }>();
  return (
    <PageState
      kind="not-found"
      title={t("notFoundTitle")}
      description={t("notFoundDescription")}
      action={
        <Button icon="chevron-left" asChild>
          <Link href={dashboardsHref(workspaceId)}>
            {t("backToDashboards")}
          </Link>
        </Button>
      }
    />
  );
}
