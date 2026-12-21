import type { Metadata } from "next";
import Link from "next/link";

import { getT } from "@/lib/i18n/server";

import { OutsideShellDemo } from "./outside-shell-demo";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("gallery.outsideShell");
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

/**
 * A bare page under the root layout's notice provider, without the shell
 * and without a provider of its own (spec "Notices outside the shell"):
 * its notices show in OutsideShellNotices, the bar at the bottom at every
 * width. One button per notice of deployNotices (lib/deploy-notices), the
 * two states of a new deployment, which the watcher never says in a build
 * without a real commit; a notes field with a leave guard, so "Reload
 * now" asks. Checked by e2e/shell-notifications.spec.ts and the visual
 * state "deploy-notice" (admin.visual.spec.ts).
 */
export default async function OutsideShellGalleryPage() {
  const t = await getT("gallery.outsideShell");
  return (
    <div className="flex min-h-dvh flex-col">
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
      <main
        data-testid="outside-shell-demo"
        className="mx-auto flex w-full max-w-[720px] min-w-0 flex-col gap-5 px-5 pt-6 pb-32 max-phone:px-4"
      >
        <h1 className="m-0 text-2xl font-semibold">{t("title")}</h1>
        <p className="m-0 text-ink-muted">{t("intro")}</p>
        <OutsideShellDemo />
      </main>
    </div>
  );
}
