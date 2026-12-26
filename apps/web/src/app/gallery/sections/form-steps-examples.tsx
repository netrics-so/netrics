"use client";

import { useState } from "react";

import { Actions } from "@netrics/ui/components/actions";
import { Button } from "@netrics/ui/components/button";
import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";
import {
  IssueList,
  type IssueListItem,
} from "@netrics/ui/components/issue-list";

/**
 * "Before you continue" whose fields are not all in sight: the Name field
 * shows, Scopes sits in a closed part. Following the Scopes item opens
 * that part (onReveal), then the focus moves into it.
 */
export function IssueListRevealExample({
  title,
  nameLabel,
  nameError,
  partLabel,
  scopesLabel,
  scopesError,
}: {
  title: string;
  nameLabel: string;
  nameError: string;
  partLabel: string;
  scopesLabel: string;
  scopesError: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex max-w-180 min-w-0 flex-col gap-5">
      <Field label={nameLabel} error={nameError}>
        <Input id="gallery-form-steps-name" defaultValue="" />
      </Field>
      <Actions>
        <Button
          variant="secondary"
          size="small"
          icon={open ? "chevron-down" : "chevron-right"}
          aria-expanded={open}
          aria-controls="gallery-form-steps-part"
          onClick={() => setOpen((shown) => !shown)}
        >
          {partLabel}
        </Button>
      </Actions>
      <div id="gallery-form-steps-part" className="flex min-w-0 flex-col">
        {open ? (
          <Field label={scopesLabel} error={scopesError}>
            <Input id="gallery-form-steps-scopes" defaultValue="" />
          </Field>
        ) : null}
      </div>
      <IssueList
        title={title}
        items={[
          { id: "name", label: nameError, target: "gallery-form-steps-name" },
          {
            id: "scopes",
            label: scopesError,
            target: "gallery-form-steps-scopes",
          },
        ]}
        onReveal={(target) => {
          if (target === "gallery-form-steps-scopes") setOpen(true);
        }}
      />
    </div>
  );
}

/**
 * "Before you continue" with an item that has no field but an action
 * (Task 20): its words and a small button under them; pressing it drops
 * the item, as the Studio's "Discard this text" does.
 */
export function IssueListActionExample({
  title,
  items,
  held,
}: {
  title: string;
  items: IssueListItem[];
  held: { id: string; label: string; action: string; name: string };
}) {
  const [discarded, setDiscarded] = useState(false);
  return (
    <IssueList
      title={title}
      items={[
        ...items,
        ...(discarded
          ? []
          : [
              {
                id: held.id,
                label: held.label,
                action: {
                  label: held.action,
                  name: held.name,
                  onClick: () => setDiscarded(true),
                },
              },
            ]),
      ]}
    />
  );
}
