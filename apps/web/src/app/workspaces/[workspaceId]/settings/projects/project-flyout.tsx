"use client";

import { IDEMPOTENCY_KEY_REUSED, type Project } from "@netrics/contracts";
import { Button } from "@netrics/ui/components/button";
import { Field } from "@netrics/ui/components/field";
import { Icon } from "@netrics/ui/components/icon";
import { Input } from "@netrics/ui/components/input";
import { useId, useRef, useState, type FormEvent } from "react";

import {
  FormFailure,
  useFormFlyout,
  useOpenings,
  useUnchangedReason,
} from "@/components/form-flyout";
import { GuardedFlyout } from "@/components/guarded-flyout";
import { useRouteRefresh } from "@/components/page/use-route-refresh";
import {
  ApiError,
  apiErrorMessage,
  createProject,
  renameProject,
} from "@/lib/api";
import { useLocale, useT } from "@/lib/i18n/client";
import { useNotify } from "@/lib/notify/notify-provider";
import { PROJECT_NAME_MAX, projectName } from "@/lib/projects";
import { randomUuid } from "@/lib/uuid";
import { refusedAction } from "@/lib/refused-action";

/*
 * The project flyout of the Projects page (spec "Projects",
 * `?project=new|<id>`): one field, "Name". Create makes the project,
 * Rename renames it (disabled with "No changes to save." while the name
 * is the project's). URL state of the list (the page's useFlyoutParam);
 * each opening is a new form (components/form-flyout), and the last
 * project stays in sight while it closes. A name of spaces only, or one
 * over 100 characters, is the field's error and sends nothing. The result
 * is a notice and the list read again; a project gone meanwhile (404) or
 * a role that may no longer (403) is told by a notice and closes the
 * flyout; any other failure is the form's Banner, with the name kept.
 * A create sends this opening's Idempotency-Key (#1370), made when the
 * form mounts: Create pressed again after an answer that never came makes
 * no second project; the server answers with the first one.
 */

/** What the flyout shows: a new project, or the one renamed. */
export type ProjectFlyoutTarget = "new" | Project;

export type ProjectFlyoutProps = {
  workspaceId: string;
  /** null while closed. */
  target: ProjectFlyoutTarget | null;
  onOpenChange: (open: boolean) => void;
};

export function ProjectFlyout(props: ProjectFlyoutProps) {
  const open = props.target !== null;
  const [shown, setShown] = useState<ProjectFlyoutTarget | null>(props.target);
  if (props.target !== null && props.target !== shown) setShown(props.target);
  const opening = useOpenings(open);
  const current = props.target ?? shown;
  if (opening === 0 || current === null) return null;
  return (
    <ProjectPanel key={opening} {...props} open={open} current={current} />
  );
}

function ProjectPanel({
  workspaceId,
  onOpenChange,
  open,
  current,
}: ProjectFlyoutProps & { open: boolean; current: ProjectFlyoutTarget }) {
  const t = useT("projectsPage");
  const common = useT("common");
  const locale = useLocale();
  const refreshRoute = useRouteRefresh();
  const notify = useNotify();
  const formId = `${useId()}project`;
  const project = current === "new" ? null : current;
  const initial = project?.name ?? "";
  const [name, setName] = useState(initial);
  const [nameError, setNameError] = useState<string | null>(null);
  const [failure, setFailure] = useState<{
    message: string;
    attempt: number;
  } | null>(null);
  const [pending, setPending] = useState(false);
  // This opening's key: every create of it sends the same one.
  const [key] = useState(randomUuid);
  // Saved, or found changed elsewhere: nothing is unsaved.
  const [settled, setSettled] = useState(false);
  const sending = useRef(false);
  const changed = name.trim() !== initial;
  const flyout = useFormFlyout({
    open,
    // The same test as Save's: spaces at the ends change nothing.
    dirty: !settled && changed,
    busy: pending,
    onClose: () => onOpenChange(false),
    discard: { title: t("flyout.discardTitle"), text: t("flyout.discardText") },
  });
  const unchanged = useUnchangedReason(project === null || changed);

  function done() {
    setSettled(true);
    flyout.closeWhenClean();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current || unchanged !== null) return;
    const checked = projectName(name);
    if ("error" in checked) {
      setNameError(
        checked.error === "empty"
          ? t("flyout.nameEmpty")
          : t("flyout.nameTooLong"),
      );
      return;
    }
    sending.current = true;
    setPending(true);
    setNameError(null);
    setFailure(null);
    try {
      if (project === null) {
        await createProject(workspaceId, checked.name, key);
        notify({
          kind: "success",
          title: t("done.created", { name: checked.name }),
        });
      } else {
        await renameProject(workspaceId, project.id, checked.name);
        notify({
          kind: "success",
          title: t("done.renamed", { name: checked.name }),
        });
      }
      refreshRoute();
      done();
    } catch (cause) {
      // 404: the project (a rename) or the workspace (a create) is gone.
      const refused = refusedAction(cause, (kind) =>
        kind === "forbidden"
          ? t("failed.forbidden")
          : project
            ? t("failed.gone", { name: project.name })
            : common("refused.workspaceGone"),
      );
      if (refused) {
        notify({ kind: "error", title: refused });
        refreshRoute();
        done();
      } else {
        const message = apiErrorMessage(cause, locale);
        setFailure((last) => ({ message, attempt: (last?.attempt ?? 0) + 1 }));
        // No answer (the connection dropped), or a create under this key
        // made with the name sent first: the change may have landed, so
        // the list behind the flyout is read again once it has closed
        // (useRouteRefresh, #1378).
        if (
          !(cause instanceof ApiError) ||
          cause.code === IDEMPOTENCY_KEY_REUSED
        )
          refreshRoute();
      }
    } finally {
      sending.current = false;
      setPending(false);
    }
  }

  return (
    <>
      <GuardedFlyout
        {...flyout.flyoutProps}
        title={
          project === null
            ? t("flyout.newTitle")
            : t("flyout.renameTitle", { name: project.name })
        }
        description={
          project === null
            ? t("flyout.newDescription")
            : t("flyout.renameDescription")
        }
        icon={<Icon name={project === null ? "folder" : "pencil"} size={18} />}
        closeLabel={common("close")}
        data-testid="project-flyout"
        footer={
          <>
            <Button
              variant="secondary"
              disabled={pending}
              onClick={flyout.requestClose}
            >
              {common("cancel")}
            </Button>
            <Button
              type="submit"
              form={formId}
              loading={pending}
              disabled={unchanged !== null}
              {...(unchanged !== null ? { disabledReason: unchanged } : {})}
            >
              {project === null ? t("flyout.create") : t("flyout.rename")}
            </Button>
          </>
        }
      >
        <form
          id={formId}
          className="flex min-w-0 flex-col gap-5"
          onSubmit={(event) => void submit(event)}
          noValidate
        >
          <FormFailure
            title={failure?.message ?? null}
            attempt={failure?.attempt ?? 0}
          />
          <Field
            label={t("flyout.name")}
            {...(nameError ? { error: nameError } : {})}
          >
            <Input
              name="name"
              autoComplete="off"
              maxLength={PROJECT_NAME_MAX}
              value={name}
              disabled={pending}
              onChange={(event) => {
                setName(event.target.value);
                setNameError(null);
              }}
            />
          </Field>
        </form>
      </GuardedFlyout>
      {flyout.dialog}
    </>
  );
}
