"use client";

import { useState } from "react";

import type {
  ConnectionDetail,
  CustomApiDefinitionResponse,
} from "@netrics/contracts";
import { Actions } from "@netrics/ui/components/actions";

import { ConnectDefinition } from "@/components/custom-api/connect-definition";

import { DoneActions, StepDone } from "../../../connections/new/step-done";

/**
 * The connect page's body (plan Task 20): the form in a 720 px column;
 * once the connection exists, Add source's done step in its place (what
 * was created and its three next actions: open the source, add another,
 * build a dashboard), so both ways to a new source end alike.
 */
export function ConnectBody({
  workspaceId,
  definition,
  projects,
  minRefreshMinutes,
}: {
  workspaceId: string;
  definition: CustomApiDefinitionResponse["definition"];
  projects: ReadonlyArray<{
    id: string;
    name: string;
    archivedAt: string | null;
  }>;
  minRefreshMinutes?: number;
}) {
  const [connected, setConnected] = useState<ConnectionDetail | null>(null);
  // A direct child of Page takes the page's width; the column inside it
  // keeps the readable 720 px.
  return (
    <div className="min-w-0">
      <div className="flex w-full min-w-0 max-w-180 flex-col gap-6">
        {connected ? (
          <>
            <StepDone
              connection={connected}
              connectorName={definition.name}
              projectName={
                projects.find((project) => project.id === connected.projectId)
                  ?.name ?? null
              }
              count={1}
              fresh
            />
            <Actions align="end">
              <DoneActions
                workspaceId={workspaceId}
                connectionId={connected.id}
                count={1}
                realSource
              />
            </Actions>
          </>
        ) : (
          <ConnectDefinition
            workspaceId={workspaceId}
            definition={definition}
            projects={projects}
            onConnected={setConnected}
            {...(minRefreshMinutes !== undefined ? { minRefreshMinutes } : {})}
          />
        )}
      </div>
    </div>
  );
}
