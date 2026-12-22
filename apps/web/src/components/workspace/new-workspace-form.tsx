"use client";

import { useEffect, useRef, type ReactElement } from "react";

import { Checkbox } from "@netrics/ui/components/checkbox";
import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";

import { useT } from "@/lib/i18n/client";

import { WORKSPACE_NAME_MAX, type useNewWorkspace } from "./use-new-workspace";

/**
 * The new workspace's two fields, for `/` and the shell's flyout alike:
 * "Workspace name" (`autocomplete="organization"`, 100 characters at
 * most) and the demo box, ticked by default. The caller renders the form
 * element, the button and the failure that belongs to no field; the
 * fields are disabled while the request runs, and a refused name takes
 * the focus with its error.
 */
export function NewWorkspaceForm({
  form,
  autoFocus = false,
}: {
  form: ReturnType<typeof useNewWorkspace>;
  /** The focus on the name when the form appears (the entry page). */
  autoFocus?: boolean;
}): ReactElement {
  const t = useT("workspace.newWorkspace");
  const input = useRef<HTMLInputElement>(null);

  // Each told field failure takes the focus, also with the same words.
  const { nameError, told } = form;
  useEffect(() => {
    if (nameError !== null) input.current?.focus();
  }, [nameError, told]);
  useEffect(() => {
    if (autoFocus) input.current?.focus();
  }, [autoFocus]);

  return (
    <>
      <Field
        label={t("name")}
        {...(form.nameError ? { error: form.nameError } : {})}
      >
        <Input
          ref={input}
          name="name"
          autoComplete="organization"
          placeholder={t("namePlaceholder")}
          maxLength={WORKSPACE_NAME_MAX}
          value={form.name}
          disabled={form.pending}
          onChange={(event) => form.setName(event.target.value)}
        />
      </Field>
      <Checkbox
        name="withDemo"
        label={t("demo")}
        description={t("demoDescription")}
        checked={form.demo}
        onCheckedChange={form.setDemo}
        disabled={form.pending}
      />
    </>
  );
}
