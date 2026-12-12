"use client";

import type { CustomApiDefinitionResponse } from "@netrics/contracts";

// The builder keeps its own styles until Tasks 21 to 23 rebuild it.
import "@/app/styles/custom-api.css";
import "@/app/styles/data.css";
import { CustomApiBuilder } from "@/components/custom-api/builder";

/** The Builder tab: the builder as it is, on the current version. */
export function BuilderTab(props: {
  workspaceId: string;
  definition: CustomApiDefinitionResponse["definition"];
  projects: ReadonlyArray<{
    id: string;
    name: string;
    archivedAt: string | null;
  }>;
  draftId: string | null;
}) {
  return (
    <div className="custom-api-page min-w-0">
      <CustomApiBuilder
        // A restored version reloads the builder on its document.
        key={props.definition.currentVersion}
        workspaceId={props.workspaceId}
        definition={props.definition}
        canEdit
        projects={props.projects}
        draftId={props.draftId}
      />
    </div>
  );
}
