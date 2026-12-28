import StudioLoading from "@/app/workspaces/[workspaceId]/dashboards/[dashboardId]/studio/(editor)/loading";

import { StudioErrorState } from "./studio-error-state";

/**
 * The Studio's loading and error states, for the `studio` visual suite:
 * both come from the Studio's server reads inside the document's own
 * response, which a test cannot hold or fail on its own, so this page
 * renders the real `(editor)/loading.tsx` and the view of
 * `studio/error.tsx` (its way back leads to `/`: this page has no
 * workspace in its address), filling the viewport (no shell around them:
 * no top bar, no menu; in the app they fill the shell's content):
 * `?state=loading` (default) or `?state=error`. No text of its own, not
 * in the gallery's index; `noindex` from its layout.
 */
export default async function StudioStatesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { state } = await searchParams;
  return (
    <main
      data-testid="studio-states"
      className="flex h-dvh min-h-0 min-w-0 flex-col overflow-auto bg-surface"
    >
      {state === "error" ? <StudioErrorState /> : <StudioLoading />}
    </main>
  );
}
