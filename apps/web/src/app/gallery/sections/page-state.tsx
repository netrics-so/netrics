import { Button } from "@netrics/ui/components/button";
import { PageHeaderSkeleton } from "@netrics/ui/components/page-header-skeleton";
import { PageState } from "@netrics/ui/components/page-state";
import Link from "next/link";
import type { ReactNode } from "react";

import { getT } from "@/lib/i18n/server";

import { GalleryGroup, GallerySection } from "../section";
import type { GalleryQuery } from "./wizard";

/** The gallery's own URL with its query (?theme, ?locale) kept. */
function galleryHref(query: GalleryQuery): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined) continue;
    for (const one of Array.isArray(value) ? value : [value])
      params.append(key, one);
  }
  const search = params.toString();
  return search ? `/gallery?${search}` : "/gallery";
}

/** A stand-in for a page's content area: the state fills and centres in it. */
function StateBox({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-80 min-w-0 flex-col rounded-card bg-background ring-1 ring-line-soft ring-inset">
      {children}
    </div>
  );
}

/**
 * PageState's kinds as a page shows them: an error with "Try again", a
 * second way on and a labelled reference; no access with who can grant it
 * and the way back; not found with a long unbroken name in its
 * description; success (a flow on its own page done: a screen paired)
 * with its next step and a second way on. Each sits in a stand-in for the page's content area. The
 * gallery has its own <h1>, so the examples' titles are h4s (under the
 * section's h2 and the group's h3); in the app a state is the page's h1.
 */
export async function PageStateSection({ query }: { query: GalleryQuery }) {
  const t = await getT("gallery.pageState");
  const back = (label: string) => (
    <Button icon="chevron-left" asChild>
      <Link href={galleryHref(query)} scroll={false}>
        {label}
      </Link>
    </Button>
  );
  return (
    <GallerySection name="page-state" heading={t("heading")}>
      <GalleryGroup label={t("error")}>
        <StateBox>
          <PageState
            kind="error"
            title={t("errorTitle")}
            description={t("errorDescription")}
            action={
              <Button icon="refresh" data-testid="gallery-page-state-retry">
                {t("retry")}
              </Button>
            }
            secondaryAction={
              <Button variant="secondary" asChild>
                <Link href={galleryHref(query)} scroll={false}>
                  {t("errorHome")}
                </Link>
              </Button>
            }
            detailLabel={t("errorDetailLabel")}
            detail={t("errorDetail")}
            headingLevel={4}
            data-testid="gallery-page-state-error"
          />
        </StateBox>
      </GalleryGroup>
      <GalleryGroup label={t("noAccess")}>
        <StateBox>
          <PageState
            kind="no-access"
            title={t("noAccessTitle")}
            description={t("noAccessDescription")}
            action={back(t("noAccessBack"))}
            headingLevel={4}
            data-testid="gallery-page-state-no-access"
          />
        </StateBox>
      </GalleryGroup>
      <GalleryGroup label={t("notFound")}>
        <StateBox>
          <PageState
            kind="not-found"
            title={t("notFoundTitle")}
            description={t("notFoundDescription")}
            action={back(t("notFoundBack"))}
            headingLevel={4}
            data-testid="gallery-page-state-not-found"
          />
        </StateBox>
      </GalleryGroup>
      <GalleryGroup label={t("success")}>
        <StateBox>
          <PageState
            kind="success"
            title={t("successTitle")}
            description={t("successDescription")}
            action={
              <Button asChild>
                <Link href={galleryHref(query)} scroll={false}>
                  {t("successAction")}
                </Link>
              </Button>
            }
            secondaryAction={
              <Button variant="secondary">{t("successSecondary")}</Button>
            }
            headingLevel={4}
            data-testid="gallery-page-state-success"
          />
        </StateBox>
      </GalleryGroup>
      {/* A loading.tsx's header while the page's words are not known. */}
      <GalleryGroup label={t("loading")}>
        <PageHeaderSkeleton loadingLabel={t("loadingLabel")} />
      </GalleryGroup>
    </GallerySection>
  );
}
