import type { Metadata } from "next";
import Link from "next/link";

import { Button } from "@netrics/ui/components/button";
import { PageState } from "@netrics/ui/components/page-state";

import { SetupForm } from "@/app/(entry)/setup/setup-form";
import { EntryShell } from "@/components/entry/entry-shell";
import { getT } from "@/lib/i18n/server";

import { EntryFrameDemo } from "./entry-frame-demo";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("gallery.entryFrame");
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

type State = "short" | "long" | "done";

/**
 * The entry frame (EntryFrame in the app's EntryShell, with EntryBlock
 * and useEntryForm) as the entry pages use it, filling the window:
 * ?state=short (the default) a sign-in, ?state=long a first setup with
 * a Banner and two field errors, ?state=done a finished state (a
 * PageState at heading level 1 in place of the form); ?account=1 adds
 * the footer's "Signed in as" line. Checked by e2e/shell-entry.spec.ts
 * and the visual checks (gallery.visual.spec.ts, "entry frame").
 *
 * ?example=setup is an app page's own block instead: the real first-setup
 * form (SetupForm, empty, as with NETRICS_SETUP_TOKEN set), whose page
 * redirects away on every stack with open sign-up; its state is snapped
 * here (admin.visual.spec.ts, "setup"). It sends what the page sends.
 */
export default async function EntryFrameGalleryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const state: State =
    query.state === "long" ? "long" : query.state === "done" ? "done" : "short";
  const t = await getT("gallery.entryFrame");
  return (
    <EntryShell
      account={query.account === "1" ? { email: "dana@example.org" } : null}
    >
      {query.example === "setup" ? (
        <SetupForm initialToken="" />
      ) : state === "done" ? (
        <PageState
          kind="success"
          headingLevel={1}
          title={t("done.title")}
          description={t("done.description")}
          action={
            <Button asChild>
              <Link href="/gallery/entry-frame">{t("done.back")}</Link>
            </Button>
          }
        />
      ) : (
        <EntryFrameDemo state={state} />
      )}
    </EntryShell>
  );
}
