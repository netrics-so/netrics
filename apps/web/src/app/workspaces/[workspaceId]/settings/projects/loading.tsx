import { Page } from "@netrics/ui/components/page";

import { ProjectsListSkeleton } from "./projects-table";

/**
 * The Projects page while it loads: the header, the Active tile and the
 * table's skeleton rows, so nothing moves when the page arrives.
 */
export default function ProjectsLoading() {
  return (
    <Page width="full">
      <ProjectsListSkeleton />
    </Page>
  );
}
