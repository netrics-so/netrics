"use client";

import type { ReactNode } from "react";

import type { CustomApiDefinitionResponse } from "@netrics/contracts";

import { CustomApiBuilder } from "@/components/custom-api/builder";

/** The Builder tab: the builder on the current version (plan Task 21). */
export function BuilderTab(props: {
  workspaceId: string;
  definition: CustomApiDefinitionResponse["definition"];
  projects: ReadonlyArray<{
    id: string;
    name: string;
    archivedAt: string | null;
  }>;
  draftId: string | null;
  /** The `?step=` the page was loaded with. */
  step: string | null;
  /** The OAuth sign-in's outcome, above the step. */
  banner?: ReactNode;
}) {
  return (
    <CustomApiBuilder
      // A restored version reloads the builder on its document.
      key={props.definition.currentVersion}
      workspaceId={props.workspaceId}
      definition={props.definition}
      canEdit
      projects={props.projects}
      draftId={props.draftId}
      step={props.step}
      banner={props.banner}
    />
  );
}
