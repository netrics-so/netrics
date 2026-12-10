import { PAGE_SCROLL_CONTAINER } from "@netrics/ui/components/page";
import { cn } from "@netrics/ui/lib/cn";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";

import { getT } from "@/lib/i18n/server";
import { SPLIT_COOKIE } from "@/lib/preference-cookies";
import { parseSplit } from "@/lib/preferences";

import { EditorFrameDemo } from "./editor-frame-demo";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("gallery.editorFrame");
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

/**
 * The Data editors' frame (EditorFrame) with long content in both panes,
 * inside the same stand-in for the shell as /gallery/page-frame: a strip
 * where the top bar is, the menu's room and a content container with the
 * shell's padding (PAGE_SCROLL_CONTAINER). The split comes from this
 * browser's cookie, read here as the Data page reads it. Checked by
 * e2e/editor-frame.spec.ts and the visual checks (gallery.visual.spec.ts,
 * "editor frame").
 */
export default async function EditorFrameGalleryPage() {
  const t = await getT("gallery.editorFrame");
  const split = parseSplit((await cookies()).get(SPLIT_COOKIE)?.value);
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
          data-testid="editor-frame-demo"
          className={cn(
            "min-w-0 overflow-auto overscroll-contain rounded-tl-frame bg-surface max-phone:rounded-t-frame",
            PAGE_SCROLL_CONTAINER,
          )}
        >
          <EditorFrameDemo initialSplit={split.preparation} />
        </main>
      </div>
    </div>
  );
}
