import { PAGE_SCROLL_CONTAINER } from "@netrics/ui/components/page";
import { cn } from "@netrics/ui/lib/cn";
import type { Metadata } from "next";
import Link from "next/link";

import { getT } from "@/lib/i18n/server";

import { PageFrameDemo } from "./page-frame-demo";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("gallery.pageFrame");
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

/**
 * The page frame (Page, PageHeader, Section) on a long page, inside a
 * stand-in for the shell: a strip where the top bar is, the menu's room
 * and a content container that scrolls while the window does not, with
 * the shell's corner and padding (PAGE_SCROLL_CONTAINER). The pinned bar
 * behaves here as it does in the app. ?title=long puts a 200-character
 * title in; ?header=detail shows a detail page's head (icon, status, menu
 * actions). Checked by e2e/shell-page-header.spec.ts and the visual
 * checks (gallery.visual.spec.ts, "page frame").
 */
export default async function PageFrameGalleryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { title, header } = await searchParams;
  const t = await getT("gallery.pageFrame");
  return (
    <div className="grid h-dvh grid-rows-[auto_minmax(0,1fr)] overflow-hidden">
      <div className="flex min-w-0 items-center gap-3 px-5 pt-4 pb-3 max-phone:px-4">
        <Link
          href="/gallery"
          className="shrink-0 rounded-small font-semibold text-ink no-underline outline-none focus-visible:focus-ring"
        >
          {t("back")}
        </Link>
        <span aria-hidden="true" className="text-ink-faint">
          /
        </span>
        <span className="min-w-0 truncate text-ink-muted">{t("strip")}</span>
      </div>
      <div className="grid min-h-0 grid-cols-[232px_minmax(0,1fr)] max-phone:grid-cols-[minmax(0,1fr)]">
        <div className="max-phone:hidden" />
        <main
          data-testid="page-frame-demo"
          className={cn(
            "min-w-0 overflow-auto overscroll-contain rounded-tl-frame bg-surface max-phone:rounded-t-frame",
            PAGE_SCROLL_CONTAINER,
          )}
        >
          <PageFrameDemo
            longTitle={title === "long"}
            detail={header === "detail"}
          />
        </main>
      </div>
    </div>
  );
}
