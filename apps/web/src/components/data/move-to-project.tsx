"use client";
import { useState, type ReactNode } from "react";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Field } from "@netrics/ui/components/field";
import { Modal } from "@netrics/ui/components/modal";
import { Select } from "@netrics/ui/components/select";
import { useT } from "@/lib/i18n/client";
import { useNotify } from "@/lib/notify/notify-provider";
import { projectChoices } from "@/lib/project-scope";

/** The select's value for "No project" (no project id holds a NUL). */
const NO_PROJECT = "\u0000none";

/**
 * "Move to project" for an item opened in an editor (#573, #640): a modal
 * with the project select, opened from the editor's menu. It saves only
 * on Move and says where the item landed (a notice); a failure keeps the
 * modal and the choice, with the error. Render `dialog` in the page.
 */
export function useMoveToProject({
  name,
  projects,
  value,
  onSave,
  describeError,
}: {
  /** The item's name, for the title. */
  name: string;
  projects: ReadonlyArray<{
    id: string;
    name: string;
    archivedAt: string | null;
  }>;
  /** The item's project now (null: none). */
  value: string | null;
  /** Stores the choice; throws when it was not stored. */
  onSave: (projectId: string | null) => Promise<unknown>;
  describeError: (cause: unknown) => string;
}): { open: () => void; dialog: ReactNode } {
  const t = useT("data.moveToProject");
  const projectT = useT("dashboardsPage.projects");
  const notify = useNotify();
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState(value ?? NO_PROJECT);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function move() {
    if (saving) return;
    const projectId = choice === NO_PROJECT ? null : choice;
    setSaving(true);
    setError(null);
    try {
      await onSave(projectId);
      const target = projects.find((project) => project.id === projectId);
      notify({
        kind: "success",
        title: target
          ? projectT("savedTo", { name: target.name })
          : projectT("savedNone"),
      });
      setOpen(false);
    } catch (cause) {
      setError(describeError(cause));
    } finally {
      setSaving(false);
    }
  }
  const dialog = (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!saving) setOpen(next);
      }}
      title={t("title", { name })}
      footer={
        <>
          <Button
            variant="secondary"
            disabled={saving}
            onClick={() => setOpen(false)}
          >
            {t("cancel")}
          </Button>
          <Button
            loading={saving}
            disabled={(choice === NO_PROJECT ? null : choice) === value}
            onClick={() => void move()}
          >
            {t("move")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={projectT("project")}>
          <Select
            value={choice}
            onValueChange={setChoice}
            disabled={saving}
            options={[
              { value: NO_PROJECT, label: projectT("noProject") },
              ...projectChoices(projects, value).map((project) => ({
                value: project.id,
                label:
                  project.archivedAt === null
                    ? project.name
                    : `${project.name} (${projectT("archived")})`,
              })),
            ]}
          />
        </Field>
        {error ? <Banner tone="error" role="alert" title={error} /> : null}
      </div>
    </Modal>
  );
  return {
    open: () => {
      setChoice(value ?? NO_PROJECT);
      setError(null);
      setOpen(true);
    },
    dialog,
  };
}
