"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";

import { Button } from "@netrics/ui/components/button";
import { Icon } from "@netrics/ui/components/icon";
import { useRouter } from "next/navigation";

import {
  FormFailure,
  useFormFlyout,
  useOpenings,
} from "@/components/form-flyout";
import { GuardedFlyout } from "@/components/guarded-flyout";
import { NewWorkspaceForm } from "@/components/workspace/new-workspace-form";
import { useNewWorkspace } from "@/components/workspace/use-new-workspace";
import { overviewHref } from "@/lib/admin-links";
import { homeHref } from "@/lib/entry-links";
import { useT } from "@/lib/i18n/client";
import { useNotify } from "@/lib/notify/notify-provider";

/*
 * The shell's New workspace flyout (spec "New workspace"): the workspace
 * switcher's "New workspace", the palette's "Create workspace" and
 * Settings' "New workspace" open this one flyout. It is the shell's own
 * state, not URL state (it belongs to no list); `/?new=1` stays the page
 * for direct links. The fields and the request are `/`'s
 * (NewWorkspaceForm, useNewWorkspace); the lifecycle is
 * components/form-flyout's: a new form per opening, the discard question
 * for a typed name, the failure at the top with the focus.
 *
 * Success is a full navigation to the new workspace's Overview (the shell
 * is rebuilt around another workspace). 403 `email_not_confirmed` (mail
 * was turned on after this account made its workspaces) is a full load of
 * `/?new=1`, where the confirm step is: a refresh inside the shell would
 * show nothing. Before either, the form turns clean, so the leave guard
 * asks nothing on the way out.
 */

type Opener = { open(): void };

/**
 * Without the shell (a test of a single part): the page for a new
 * workspace, so the entry never does nothing.
 */
const FALLBACK: Opener = {
  open: () => window.location.assign(homeHref({ new: true })),
};

const NewWorkspaceContext = createContext<Opener>(FALLBACK);

/** Opens the shell's New workspace flyout. */
export function useNewWorkspaceFlyout(): { open(): void } {
  return useContext(NewWorkspaceContext);
}

/** The flyout's state and the flyout itself, for everything inside the shell. */
export function NewWorkspaceFlyoutProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const openFlyout = useCallback(() => setOpen(true), []);
  const opener = useMemo(() => ({ open: openFlyout }), [openFlyout]);
  return (
    <NewWorkspaceContext.Provider value={opener}>
      {children}
      <NewWorkspaceFlyout open={open} onOpenChange={setOpen} />
    </NewWorkspaceContext.Provider>
  );
}

type FlyoutProps = { open: boolean; onOpenChange: (open: boolean) => void };

export function NewWorkspaceFlyout(props: FlyoutProps) {
  const opening = useOpenings(props.open);
  if (opening === 0) return null;
  return <NewWorkspacePanel key={opening} {...props} />;
}

function NewWorkspacePanel({ open, onOpenChange }: FlyoutProps) {
  const t = useT("shell.newWorkspace");
  const form = useT("workspace.newWorkspace");
  const common = useT("common");
  const formId = `${useId()}new-workspace`;
  // Where the page goes once the form is clean: the new Overview, or the
  // confirm step; with `adopted`, the workspace a lost request had made.
  const [leaving, setLeaving] = useState<{
    href: string;
    adopted?: string;
  } | null>(null);
  const router = useRouter();
  const notify = useNotify();
  const workspace = useNewWorkspace({
    onGate: () => setLeaving({ href: homeHref({ new: true }) }),
  });

  const flyout = useFormFlyout({
    open,
    dirty: leaving === null && workspace.dirty,
    busy: workspace.pending || leaving !== null,
    onClose: () => onOpenChange(false),
    discard: { title: t("discardTitle"), text: t("discardText") },
  });

  // After the guard has seen the form clean (its effect runs first).
  // An adopted workspace is told in a notice, which a full load would
  // drop: that one rare case goes there inside the app.
  const left = useRef(false);
  useEffect(() => {
    if (leaving === null || left.current) return;
    left.current = true;
    if (leaving.adopted === undefined) {
      window.location.assign(leaving.href);
      return;
    }
    notify({
      kind: "info",
      title: form("adopted", { name: leaving.adopted }),
    });
    router.push(leaving.href);
  }, [leaving, notify, form, router]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const created = await workspace.submit();
    if (created)
      setLeaving({
        href: overviewHref(created.workspaceId),
        ...(created.adopted ? { adopted: created.adopted } : {}),
      });
  }

  const busy = workspace.pending || leaving !== null;
  return (
    <>
      <GuardedFlyout
        {...flyout.flyoutProps}
        title={t("title")}
        description={t("description")}
        icon={<Icon name="plus" size={18} />}
        closeLabel={common("close")}
        data-testid="new-workspace-flyout"
        footer={
          <>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={flyout.requestClose}
            >
              {common("cancel")}
            </Button>
            <Button type="submit" form={formId} loading={busy}>
              {busy ? form("creating") : form("create")}
            </Button>
          </>
        }
      >
        <form
          id={formId}
          className="flex min-w-0 flex-col gap-5"
          onSubmit={(event) => void submit(event)}
          noValidate
          aria-busy={busy}
        >
          <FormFailure title={workspace.error} attempt={workspace.told} />
          <NewWorkspaceForm form={workspace} />
        </form>
      </GuardedFlyout>
      {flyout.dialog}
    </>
  );
}
