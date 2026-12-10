"use client";

import { Field } from "@netrics/ui/components/field";
import { Select } from "@netrics/ui/components/select";

import { useT } from "@/lib/i18n/client";
import { projectChoices } from "@/lib/project-scope";

/** A project the connection can be moved to (or is in). */
export type ProjectOption = {
  id: string;
  name: string;
  archivedAt: string | null;
};

/** The Select's value for "No project". */
const NO_PROJECT = "none";

/**
 * The connection's project (#573) in the General form of its Settings
 * (plan Task 16): a Select saved with the form's other changes. Archived
 * projects are offered only as the current value; the server refuses
 * moving into one.
 */
export function ConnectionProject({
  projects,
  value,
  onChange,
  disabled = false,
  error,
}: {
  projects: readonly ProjectOption[];
  value: string | null;
  onChange: (projectId: string | null) => void;
  disabled?: boolean;
  /** Why the move was refused, at the field. */
  error?: string | undefined;
}) {
  const t = useT("dashboardsPage.projects");
  const options = [
    { value: NO_PROJECT, label: t("noProject") },
    ...projectChoices(projects, value).map((project) => ({
      value: project.id,
      label:
        project.archivedAt === null
          ? project.name
          : `${project.name} (${t("archived")})`,
    })),
  ];
  return (
    <Field label={t("project")} {...(error ? { error } : {})}>
      <Select
        id="connection-project"
        options={options}
        value={value ?? NO_PROJECT}
        disabled={disabled}
        onValueChange={(next) => onChange(next === NO_PROJECT ? null : next)}
      />
    </Field>
  );
}
