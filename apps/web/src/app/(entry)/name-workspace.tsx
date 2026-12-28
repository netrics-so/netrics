"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { Button } from "@netrics/ui/components/button";
import { TextLink } from "@netrics/ui/components/text-link";

import { EntryBanner, EntryBlock } from "@/components/entry/entry-block";
import { EntryMuted } from "@/components/entry/entry-muted";
import { NewWorkspaceForm } from "@/components/workspace/new-workspace-form";
import { useNewWorkspace } from "@/components/workspace/use-new-workspace";
import { overviewHref } from "@/lib/admin-links";
import { useT } from "@/lib/i18n/client";
import { useNotify } from "@/lib/notify/notify-provider";

/**
 * "Name your workspace" in the entry frame (spec "Name your workspace"):
 * the name (with the focus), the demo box (ticked), "Create workspace"
 * and the line on what comes next; for one more workspace "New
 * workspace" and "Back to {first workspace}". The block's one Banner is
 * a failed creation, else an OAuth flow that came back here without a
 * workspace. Success: the new workspace's Overview. The footer (who is
 * signed in, Sign out) is the frame's.
 */
export function NameWorkspace({
  again,
  back,
  oauthFailed,
}: {
  again: boolean;
  back: { id: string; name: string } | null;
  oauthFailed: boolean;
}) {
  const t = useT("home");
  const fields = useT("workspace.newWorkspace");
  const router = useRouter();
  const notify = useNotify();
  const form = useNewWorkspace();
  const [leaving, setLeaving] = useState(false);
  const banner = useRef<HTMLDivElement>(null);

  // Each told failure takes the focus, also with the same words again.
  const { error, told } = form;
  useEffect(() => {
    if (error !== null) banner.current?.focus();
  }, [error, told]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const created = await form.submit();
    if (!created) return;
    setLeaving(true);
    // A retry found the workspace an earlier, lost request had made.
    if (created.adopted)
      notify({
        kind: "info",
        title: fields("adopted", { name: created.adopted }),
      });
    router.replace(overviewHref(created.workspaceId));
  }

  const busy = form.pending || leaving;
  const message = form.error ?? (oauthFailed ? t("oauthFailed") : null);
  return (
    <EntryBlock
      title={again ? t("newTitle") : t("title")}
      description={t("description")}
      banner={
        message ? <EntryBanner message={message} bannerRef={banner} /> : null
      }
      links={
        again && back ? (
          <TextLink asChild>
            <Link href={overviewHref(back.id)}>
              {t("backTo", { workspace: back.name })}
            </Link>
          </TextLink>
        ) : null
      }
    >
      <form
        method="post"
        onSubmit={(event) => void submit(event)}
        noValidate
        aria-busy={busy}
        data-testid="name-workspace-form"
        className="flex flex-col gap-5"
      >
        <NewWorkspaceForm form={form} autoFocus />
        <div className="flex flex-col gap-3">
          <Button type="submit" size="form" loading={busy}>
            {busy ? fields("creating") : fields("create")}
          </Button>
          <EntryMuted>{t("next")}</EntryMuted>
        </div>
      </form>
    </EntryBlock>
  );
}
