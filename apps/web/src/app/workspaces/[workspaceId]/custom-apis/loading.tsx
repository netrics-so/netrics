"use client";

import { Page } from "@netrics/ui/components/page";
import { useParams } from "next/navigation";

import { CustomApiListSkeleton } from "@/components/custom-api/definition-list";

/**
 * The Custom APIs list while it loads: its header (Build and Import in
 * their place, not usable yet), the toolbar and skeleton rows, the
 * page's own shape (spec "Whole-page states"). Search and "Show
 * archived" change on the client, so this shows on arrival only.
 */
export default function CustomApisLoading() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  return (
    <Page width="full" aria-busy="true">
      <CustomApiListSkeleton workspaceId={workspaceId} />
    </Page>
  );
}
