"use client";

import { useRouter } from "next/navigation";
import {
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type RefObject,
} from "react";

import type { Locale } from "@netrics/domain";
import {
  CUSTOM_API_IMPORT_MAX_BYTES,
  customApiExportSchema,
} from "@netrics/contracts";
import { Button } from "@netrics/ui/components/button";
import { Checkbox } from "@netrics/ui/components/checkbox";
import { Field } from "@netrics/ui/components/field";
import { FieldGroup } from "@netrics/ui/components/field-group";
import { Input } from "@netrics/ui/components/input";
import { Select } from "@netrics/ui/components/select";
import { Textarea } from "@netrics/ui/components/textarea";

import { useConfirmation } from "@/components/confirm-dialog";
import {
  errorDetail,
  LoadErrorBanner,
  type ErrorDetail,
} from "@/components/page/load-error-banner";
import { GuardedFlyout } from "@/components/guarded-flyout";
import { CustomApiRequestError, importDefinition } from "@/lib/custom-api";
import { useLocale, useT } from "@/lib/i18n/client";
import { releaseHistoryGuard } from "@/lib/leave-guard";

type Issue = CustomApiRequestError["issues"][number];

/** A chosen file's JSON, or why it can't be sent (size, not JSON). */
export function readImportFile(
  text: string,
  bytes: number,
): { ok: true; file: unknown } | { ok: false; error: "tooLarge" | "notJson" } {
  if (bytes > CUSTOM_API_IMPORT_MAX_BYTES)
    return { ok: false, error: "tooLarge" };
  try {
    return { ok: true, file: JSON.parse(text) as unknown };
  } catch {
    return { ok: false, error: "notJson" };
  }
}

/**
 * Pasted or chosen text checked before anything is sent: not empty, at
 * most 512 KB, JSON, and an exported definition's envelope (the server
 * checks the definition inside it).
 */
export function checkImportText(
  text: string,
):
  | { ok: true; file: unknown }
  | { ok: false; error: "missing" | "tooLarge" | "notJson" | "notExport" } {
  if (text.trim() === "") return { ok: false, error: "missing" };
  const read = readImportFile(text, new TextEncoder().encode(text).length);
  if (!read.ok) return read;
  if (!customApiExportSchema.safeParse(read.file).success)
    return { ok: false, error: "notExport" };
  return read;
}

/**
 * Whether a file's definition sends JSON bodies with POST (ADR 0030): the
 * importer confirms they only read data; the file's own confirmation is
 * never taken over.
 */
export function importSendsJsonBodies(file: unknown): boolean {
  const streams = (
    (file as { definition?: { streams?: unknown } } | null)?.definition as
      { streams?: unknown } | undefined
  )?.streams;
  return (
    Array.isArray(streams) &&
    streams.some(
      (stream: unknown) =>
        (stream as { request?: { body?: { kind?: unknown } } } | null)?.request
          ?.body?.kind === "json",
    )
  );
}

/**
 * Sends the file; the new definition's id, or the refusal with the
 * definition's issues (custom_api_import_invalid lists them).
 */
export async function importFlow(
  client: { importDefinition: typeof importDefinition },
  workspaceId: string,
  input: {
    file: unknown;
    name: string;
    projectId: string | null;
    readOnlyConfirmed?: boolean;
  },
): Promise<
  | { ok: true; definitionId: string }
  | { ok: false; cause: unknown; issues: Issue[] }
> {
  try {
    const { definition } = await client.importDefinition(workspaceId, {
      file: input.file,
      ...(input.name.trim() ? { name: input.name.trim() } : {}),
      projectId: input.projectId,
      ...(input.readOnlyConfirmed ? { readOnlyConfirmed: true } : {}),
    });
    return { ok: true, definitionId: definition.id };
  } catch (cause) {
    return {
      ok: false,
      cause,
      issues: cause instanceof CustomApiRequestError ? cause.issues : [],
    };
  }
}

/** A refused definition's issues in one line: where, and what (never values). */
export function issuesText(issues: readonly Issue[]): string {
  return issues
    .map((issue) =>
      issue.path ? `${issue.path}: ${issue.message}` : issue.message,
    )
    .join("; ");
}

type Problems = {
  definition?: string;
  readOnly?: string;
  /** A refusal that names no field. */
  banner?: ErrorDetail;
};

/** Where a server refusal shows: at the definition, the confirmation, or the banner. */
export function importProblems(
  result: { cause: unknown; issues: Issue[] },
  locale: Locale,
  text: (key: "invalid", values: { issues: string }) => string,
): Problems {
  if (result.issues.length)
    return {
      definition: text("invalid", { issues: issuesText(result.issues) }),
    };
  const code =
    result.cause instanceof CustomApiRequestError ? result.cause.code : null;
  const detail = errorDetail(result.cause, locale);
  if (code === "custom_api_import_read_only_unconfirmed")
    return { readOnly: detail.text };
  if (code?.startsWith("custom_api_import") || code === "invalid_request")
    return { definition: detail.text };
  return { banner: detail };
}

const NO_PROJECT = "none";

/**
 * Import of an exported custom API (#808, plan Task 20) in a flyout from
 * the list's header: the definition pasted or read from a chosen file
 * (at most 512 KB), an optional name and project, and, for a definition
 * that sends JSON bodies with POST, the importer's own confirmation. One
 * primary action, Import. The text is checked before it is sent; a
 * refusal shows at the field it concerns (the definition's issues with
 * their paths), anything else in the flyout's banner, and nothing typed
 * is lost. A double click sends once. While something is entered,
 * leaving asks (GuardedFlyout) and closing asks before it is dropped.
 * The new definition opens on success.
 */
export function ImportDefinition({
  workspaceId,
  projects,
  open,
  onClose,
  returnFocusTo,
  client = { importDefinition },
}: {
  workspaceId: string;
  projects: { id: string; name: string }[];
  open: boolean;
  onClose: () => void;
  returnFocusTo?: RefObject<HTMLElement | null>;
  client?: { importDefinition: typeof importDefinition };
}) {
  const t = useT("customApi.import");
  const common = useT("common");
  const locale = useLocale();
  const router = useRouter();
  const formId = `${useId()}import`;
  const fileInput = useRef<HTMLInputElement>(null);
  const confirm = useConfirmation();
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [projectId, setProjectId] = useState<string>(NO_PROJECT);
  const [readOnly, setReadOnly] = useState(false);
  const [problems, setProblems] = useState<Problems>({});
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const busy = useRef(false);
  const asking = useRef(false);

  // Parsed once per text, not on every keystroke in another field.
  const checked = useMemo(() => checkImportText(text), [text]);
  const sendsJson = checked.ok && importSendsJsonBodies(checked.file);
  const dirty =
    !done &&
    (text !== "" || name !== "" || projectId !== NO_PROJECT || readOnly);

  function reset() {
    setText("");
    setFileName(null);
    setName("");
    setProjectId(NO_PROJECT);
    setReadOnly(false);
    setProblems({});
  }
  function close() {
    reset();
    onClose();
  }
  async function askToDiscard() {
    if (asking.current || pending) return;
    asking.current = true;
    const discard = await confirm.ask({
      title: t("discardTitle"),
      text: t("discardText"),
      confirm: t("discard"),
      cancel: t("keepEditing"),
      destructive: true,
    });
    asking.current = false;
    if (discard) close();
  }
  const requestClose = () =>
    pending ? undefined : dirty ? void askToDiscard() : close();

  async function choose(chosen: File | undefined) {
    if (!chosen) return;
    setProblems({});
    if (chosen.size > CUSTOM_API_IMPORT_MAX_BYTES) {
      setProblems({ definition: t("tooLarge") });
      return;
    }
    setText(await chosen.text());
    setFileName(chosen.name);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const result = checkImportText(text);
    if (!result.ok) {
      setProblems({ definition: t(result.error) });
      return;
    }
    if (importSendsJsonBodies(result.file) && !readOnly) {
      setProblems({ readOnly: t("readOnlyMissing") });
      return;
    }
    busy.current = true;
    setPending(true);
    setProblems({});
    const sent = await importFlow(client, workspaceId, {
      file: result.file,
      name,
      projectId: projectId === NO_PROJECT ? null : projectId,
      readOnlyConfirmed: importSendsJsonBodies(result.file) && readOnly,
    });
    if (sent.ok) {
      setDone(true);
      // Off the flyout's Back guard entry first, so taking it back does
      // not undo the navigation.
      await releaseHistoryGuard();
      router.push(
        `/workspaces/${workspaceId}/custom-apis/${sent.definitionId}`,
      );
      return;
    }
    busy.current = false;
    setPending(false);
    setProblems(importProblems(sent, locale, t));
  }

  return (
    <>
      <GuardedFlyout
        open={open}
        // The Flyout closes this way only when nothing is unsaved, or
        // after Leave at browser Back (GuardedFlyout): no second question.
        onOpenChange={(next) =>
          next ? undefined : pending ? undefined : close()
        }
        title={t("title")}
        description={t("description")}
        closeLabel={common("close")}
        dirty={dirty}
        onDiscardRequest={() => void askToDiscard()}
        {...(returnFocusTo ? { returnFocusTo } : {})}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={pending}
              onClick={requestClose}
            >
              {common("cancel")}
            </Button>
            <Button type="submit" form={formId} loading={pending || done}>
              {t("button")}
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
          {problems.banner ? (
            <LoadErrorBanner
              title={t("failedTitle")}
              description={t("failedDescription")}
              detail={problems.banner}
              alert
            />
          ) : null}
          <Field
            label={t("file")}
            description={
              fileName
                ? `${t("chosen", { name: fileName })} · ${t("fileDescription")}`
                : t("fileDescription")
            }
            {...(problems.definition ? { error: problems.definition } : {})}
          >
            <Textarea
              rows={8}
              spellCheck={false}
              autoComplete="off"
              value={text}
              disabled={pending}
              onChange={(event) => {
                setText(event.target.value);
                setFileName(null);
                setProblems((current) => ({
                  ...current,
                  definition: undefined,
                  banner: undefined,
                }));
              }}
            />
          </Field>
          <div>
            <Button
              variant="secondary"
              size="small"
              disabled={pending}
              onClick={() => fileInput.current?.click()}
            >
              {t("chooseFile")}
            </Button>
            <input
              ref={fileInput}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={(event) => {
                void choose(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
          </div>
          <Field
            label={t("name")}
            optionalLabel={t("optional")}
            description={t("nameDescription")}
          >
            <Input
              maxLength={100}
              value={name}
              disabled={pending}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          {projects.length ? (
            <Field label={t("project")}>
              <Select
                options={[
                  { value: NO_PROJECT, label: t("noProject") },
                  ...projects.map((project) => ({
                    value: project.id,
                    label: project.name,
                  })),
                ]}
                value={projectId}
                disabled={pending}
                onValueChange={setProjectId}
              />
            </Field>
          ) : null}
          {sendsJson ? (
            <FieldGroup
              label={t("jsonBodiesTitle")}
              description={t("jsonBodies")}
              {...(problems.readOnly ? { error: problems.readOnly } : {})}
            >
              <Checkbox
                label={t("readOnlyConfirm")}
                checked={readOnly}
                disabled={pending}
                onCheckedChange={(on) => {
                  setReadOnly(on);
                  setProblems((current) => ({
                    ...current,
                    readOnly: undefined,
                  }));
                }}
              />
            </FieldGroup>
          ) : null}
        </form>
      </GuardedFlyout>
      {confirm.dialog}
    </>
  );
}
