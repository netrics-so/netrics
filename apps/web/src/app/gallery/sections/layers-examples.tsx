"use client";

import { Button } from "@netrics/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@netrics/ui/components/dropdown-menu";
import { Field } from "@netrics/ui/components/field";
import { Icon } from "@netrics/ui/components/icon";
import { IconButton } from "@netrics/ui/components/icon-button";
import { Input } from "@netrics/ui/components/input";
import { Modal } from "@netrics/ui/components/modal";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@netrics/ui/components/popover";
import {
  PopoverGroup,
  PopoverItem,
  PopoverSeparator,
} from "@netrics/ui/components/popover-list";
import { StatusChip } from "@netrics/ui/components/status-chip";
import { Textarea } from "@netrics/ui/components/textarea";
import { Truncate } from "@netrics/ui/components/truncate";
import Link from "next/link";
import { useRef, useState } from "react";

import { GuardedFlyout } from "@/components/guarded-flyout";
import { useFlyoutParam } from "@/components/page/use-flyout-param";
import { useUrlState } from "@/components/page/use-url-state";
import { useT } from "@/lib/i18n/client";
import { useLeaveGuard } from "@/lib/leave-guard";

import { GalleryRow } from "../section";
import { SourceForm } from "./form-examples";

/*
 * The layers of the gallery, working as on a page (mockup "Layers"): the
 * create and edit flyouts with the source form, the delete confirmation
 * opened from the edit flyout's footer, the discard question of a flyout
 * with unsaved changes, a row's action menu, a popover (with rows, as the
 * shell's menus have them), the same details from a menu item in a
 * popover anchored to the menu's button, and a modal with long text. The modals are rendered beside the flyouts, not inside them,
 * as useConfirmation's dialog is on real pages: the layer stack still
 * closes the top one first.
 *
 * Below the buttons, a list row as on a table page: its more menu opens
 * the edit flyout and the delete confirmation, follows a link, and holds
 * an item disabled with a reason. When the flyout or the modal closes,
 * the focus is back on the row's more button (the menu hands its trigger
 * to the layer; no ref is wired here).
 *
 * The flyouts are URL state, as on a page (useFlyoutParam):
 * `?galleryFlyout=create|edit` opens one, a direct load included; Back
 * closes it, and asks first while it holds unsaved input. With
 * `?galleryEditor=1`, below the row, an editor beside a filter of its
 * list (EditorWithFilter): a dirty editor's Back guard holds after the
 * filter was typed (#1152, e2e/back-guard-shallow.spec.ts), and a goal
 * flyout (`?galleryGoal=`) that saves, stays open and moves to the goal
 * it made.
 */

type FlyoutKind = "create" | "edit";

const isFlyoutKind = (value: string): value is FlyoutKind =>
  value === "create" || value === "edit";

export function LayersExamples() {
  const t = useT("gallery.layers");
  const param = useFlyoutParam("galleryFlyout", { valid: isFlyoutKind });
  const editorShown = useUrlState().get("galleryEditor") === "1";
  const flyout =
    param.value !== null && isFlyoutKind(param.value) ? param.value : null;
  // Which flyout was open last: its content stays while it slides out.
  const [shown, setShown] = useState<FlyoutKind>(flyout ?? "create");
  if (flyout !== null && flyout !== shown) setShown(flyout);
  const [dirty, setDirty] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [long, setLong] = useState(false);
  // What the row's items ran (visually hidden): Edit proves it updates;
  // the item disabled with a reason never writes.
  const [last, setLast] = useState<string | null>(null);
  const keepEditing = useRef<HTMLButtonElement>(null);
  const cancelDelete = useRef<HTMLButtonElement>(null);
  const cancelLong = useRef<HTMLButtonElement>(null);
  // The action menu's button: the anchor of the popover its "Sync
  // details" item opens.
  const menuButton = useRef<HTMLButtonElement>(null);
  const [details, setDetails] = useState(false);

  const open = (kind: FlyoutKind) => {
    setShown(kind);
    setDirty(false);
    param.open(kind);
  };
  const close = () => {
    param.close();
    setDirty(false);
  };
  const requestClose = () => (dirty ? setDiscarding(true) : close());
  const editing = shown === "edit";

  return (
    <>
      <GalleryRow>
        <Button
          icon="plus"
          data-testid="gallery-layers-create"
          onClick={() => open("create")}
        >
          {t("openCreate")}
        </Button>
        <Button
          variant="secondary"
          data-testid="gallery-layers-edit"
          onClick={() => open("edit")}
        >
          {t("openEdit")}
        </Button>
        <Button
          variant="secondary"
          data-testid="gallery-layers-confirm"
          onClick={() => setDeleting(true)}
        >
          {t("openConfirm")}
        </Button>
        <Button
          variant="secondary"
          data-testid="gallery-layers-long"
          onClick={() => setLong(true)}
        >
          {t("openLong")}
        </Button>
        <Popover>
          <PopoverTrigger
            render={
              <Button
                variant="secondary"
                icon="info"
                data-testid="gallery-layers-popover"
              />
            }
          >
            {t("openPopover")}
          </PopoverTrigger>
          <PopoverContent align="start" aria-label={t("popoverTitle")}>
            <h3 className="m-0 text-sm font-semibold">{t("popoverTitle")}</h3>
            <p className="m-0 text-ink-muted">{t("popoverText")}</p>
            <PopoverSeparator className="mx-0 my-0" />
            {/* Rows of a popover (the shell's switcher, account menu,
                bell). */}
            <PopoverGroup className="-mx-2.5 -mb-2">
              <PopoverItem icon="refresh">{t("sync")}</PopoverItem>
              <PopoverItem icon="dashboard">{t("dashboards")}</PopoverItem>
            </PopoverGroup>
          </PopoverContent>
        </Popover>
        <DropdownMenu>
          <DropdownMenuTrigger
            ref={menuButton}
            render={
              <IconButton
                icon="more"
                label={t("menuLabel")}
                data-testid="gallery-layers-menu"
              />
            }
          />
          <DropdownMenuContent>
            <DropdownMenuItem icon="pencil" onClick={() => open("edit")}>
              {t("edit")}
            </DropdownMenuItem>
            <DropdownMenuItem icon="refresh">{t("sync")}</DropdownMenuItem>
            <DropdownMenuItem icon="info" onClick={() => setDetails(true)}>
              {t("openPopover")}
            </DropdownMenuItem>
            <DropdownMenuItem icon="external-link">
              {t("dashboards")}
            </DropdownMenuItem>
            <DropdownMenuItem icon="copy">{t("move")}</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              icon="trash"
              tone="danger"
              onClick={() => setDeleting(true)}
            >
              {t("delete")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {/* Opened from a menu item, so no trigger of its own: anchored to
            the menu's button (PopoverContent `anchor`, as the Studio's
            Keyboard shortcuts), which takes the focus back on close. */}
        <Popover
          open={details}
          onOpenChange={(next) => {
            setDetails(next);
            if (!next) menuButton.current?.focus();
          }}
        >
          <PopoverContent
            anchor={menuButton}
            align="end"
            aria-label={t("popoverTitle")}
          >
            <h3 className="m-0 text-sm font-semibold">{t("popoverTitle")}</h3>
            <p className="m-0 text-ink-muted">{t("popoverText")}</p>
          </PopoverContent>
        </Popover>
      </GalleryRow>

      <div
        data-testid="gallery-layers-row"
        className="flex max-w-xl min-w-0 items-center justify-between gap-3 rounded-card py-2 pr-2 pl-3.5 ring-1 ring-line-soft ring-inset"
      >
        {/* w-0 and flex-1: the row's text takes the room left and never
            widens the page (its one-line text has no smaller width). */}
        <div className="flex w-0 min-w-0 flex-1 flex-col">
          <Truncate className="font-medium">{t("rowTitle")}</Truncate>
          <Truncate className="text-[13px] text-ink-muted">
            {t("rowContext")}
          </Truncate>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <IconButton
                icon="more"
                variant="ghost"
                label={t("rowMenuLabel")}
                data-testid="gallery-layers-row-menu"
              />
            }
          />
          <DropdownMenuContent>
            <DropdownMenuItem
              icon="pencil"
              onClick={() => {
                setLast(t("edit"));
                open("edit");
              }}
            >
              {t("edit")}
            </DropdownMenuItem>
            <DropdownMenuItem
              icon="external-link"
              render={<Link href="/gallery/page-frame" />}
            >
              {t("rowLink")}
            </DropdownMenuItem>
            <DropdownMenuItem
              icon="copy"
              disabled
              disabledReason={t("rowMoveReason")}
              onClick={() => setLast(t("move"))}
            >
              {t("move")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              icon="trash"
              tone="danger"
              onClick={() => setDeleting(true)}
            >
              {t("delete")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <p className="sr-only" data-testid="gallery-layers-log">
          {last ? t("lastAction", { action: last }) : t("noAction")}
        </p>
      </div>

      {/* Only on request (?galleryEditor=1): the journeys' page, not
          part of the gallery's pictures. */}
      {editorShown ? <EditorWithFilter /> : null}

      <GuardedFlyout
        open={flyout !== null}
        onOpenChange={(next) => (next ? null : close())}
        dirty={dirty}
        onDiscardRequest={() => setDiscarding(true)}
        closeLabel={t("close")}
        title={editing ? t("editTitle") : t("createTitle")}
        description={editing ? t("editContext") : t("createContext")}
        icon={editing ? "ST" : <Icon name="plus" size={18} />}
        footerStart={
          editing ? (
            <Button
              variant="ghost"
              icon="trash"
              className="text-bad hover:bg-bad-tint"
              onClick={() => setDeleting(true)}
            >
              {t("delete")}
            </Button>
          ) : null
        }
        footer={
          <>
            <Button variant="secondary" onClick={requestClose}>
              {t("cancel")}
            </Button>
            <Button onClick={close}>
              {editing ? t("save") : t("connect")}
            </Button>
          </>
        }
      >
        {editing ? (
          <div className="flex items-center justify-between gap-3">
            <StatusChip tone="ok">{t("healthy")}</StatusChip>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="secondary"
                    size="small"
                    icon="more"
                    data-testid="gallery-layers-flyout-menu"
                  />
                }
              >
                {t("moreActions")}
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem icon="refresh">{t("sync")}</DropdownMenuItem>
                <DropdownMenuItem icon="external-link">
                  {t("dashboards")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ) : null}
        {editing ? (
          <dl className="m-0 grid grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)] gap-x-3 gap-y-2 rounded-card p-3.5 text-[13px] ring-1 ring-line-soft ring-inset">
            <dt className="text-ink-muted">{t("feeds")}</dt>
            <dd className="m-0">{t("feedsValue")}</dd>
            <dt className="text-ink-muted">{t("connectedBy")}</dt>
            <dd className="m-0">{t("connectedByValue")}</dd>
          </dl>
        ) : null}
        {/* A new form per opening: nothing typed survives a close. */}
        <SourceForm
          key={`${shown}-${flyout === null ? "closed" : "open"}`}
          filled={editing}
          onChange={() => setDirty(true)}
        />
      </GuardedFlyout>

      <Modal
        open={discarding}
        onOpenChange={setDiscarding}
        tone="danger"
        icon="warning"
        title={t("discardTitle")}
        description={t("discardText")}
        initialFocus={keepEditing}
        footer={
          <>
            <Button
              ref={keepEditing}
              variant="secondary"
              onClick={() => setDiscarding(false)}
            >
              {t("keepEditing")}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setDiscarding(false);
                close();
              }}
            >
              {t("discard")}
            </Button>
          </>
        }
      />

      <Modal
        open={deleting}
        onOpenChange={setDeleting}
        tone="danger"
        icon="trash"
        title={t("deleteTitle")}
        description={t("deleteText")}
        initialFocus={cancelDelete}
        footer={
          <>
            <Button
              ref={cancelDelete}
              variant="secondary"
              onClick={() => setDeleting(false)}
            >
              {t("cancel")}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setDeleting(false);
                close();
              }}
            >
              {t("deleteConfirm")}
            </Button>
          </>
        }
      />

      <Modal
        open={long}
        onOpenChange={setLong}
        tone="danger"
        icon="warning"
        title={t("longTitle")}
        description={t("longText")}
        initialFocus={cancelLong}
        footer={
          <>
            <Button
              ref={cancelLong}
              variant="secondary"
              onClick={() => setLong(false)}
            >
              {t("longCancel")}
            </Button>
            <Button variant="secondary" onClick={() => setLong(false)}>
              {t("longSecondary")}
            </Button>
            <Button variant="danger" onClick={() => setLong(false)}>
              {t("longConfirm")}
            </Button>
          </>
        }
      />
    </>
  );
}

/**
 * An editor beside a filter of its list, as on a page whose editor and
 * list share the route: typing a note makes the editor dirty (its leave
 * guard with browser Back), the filter is written into the URL in place
 * (`?galleryFilter=`, useUrlState().shallow), and its two parts are
 * places (`?galleryPart=`, a shallow push each). Back after the filter
 * asks, and Stay keeps the filter in the URL and the note in the field;
 * Back from a part returns to the one before without a question.
 */
function EditorWithFilter() {
  const t = useT("gallery.layers");
  const common = useT("common");
  const url = useUrlState();
  const [notes, setNotes] = useState("");
  const [filter, setFilter] = useState(() => url.get("galleryFilter") ?? "");
  const goal = useFlyoutParam("galleryGoal");
  const leaveDialog = useLeaveGuard(notes !== "", common("leaveUnsaved"), {
    history: true,
  });
  return (
    <div className="flex max-w-xl min-w-0 flex-col gap-3">
      <Field label={t("editorNotes")}>
        <Textarea
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          rows={2}
        />
      </Field>
      <Field label={t("editorFilter")}>
        <Input
          type="search"
          value={filter}
          onChange={(event) => {
            setFilter(event.target.value);
            url.shallow({ galleryFilter: event.target.value || null });
          }}
        />
      </Field>
      {/* Parts of the editor that are places (a shallow push each), as
          tabs of an editor: Back walks them while the notes stay. */}
      <div className="flex gap-2">
        {(["a", "b"] as const).map((part) => (
          <Button
            key={part}
            variant="secondary"
            size="small"
            aria-pressed={url.get("galleryPart") === part}
            onClick={() => url.shallow({ galleryPart: part }, "push")}
          >
            {t(part === "a" ? "editorPartA" : "editorPartB")}
          </Button>
        ))}
        {/* A state pushed by the router (useUrlState().set, a push to
            the same path), as a page that navigates from code does. */}
        <Button
          variant="secondary"
          size="small"
          onClick={() =>
            url.set({ galleryStep: String(Number(url.get("galleryStep")) + 1) })
          }
        >
          {t("editorStep")}
        </Button>
      </div>
      {/* One form per `?galleryForm=`, each with its own guard (one
          form per tab, Task 25's shape), the form changed by the
          router's own push (a link): typed work asks at Back. */}
      <div className="flex gap-2">
        {(["a", "b"] as const).map((form) => (
          <Link
            key={form}
            href={url.href({ galleryForm: form })}
            scroll={false}
            className="rounded-small text-sm font-semibold text-ink underline underline-offset-4 outline-none focus-visible:focus-ring"
          >
            {t(form === "a" ? "editorFormA" : "editorFormB")}
          </Link>
        ))}
      </div>
      <FormOfTab
        key={url.get("galleryForm") ?? "a"}
        form={url.get("galleryForm") ?? "a"}
      />
      {/* A flyout that creates, stays open after its save and moves to
          what it made (`?galleryGoal=new`, then `=7` by the router's
          replace): one form per goal. */}
      <div>
        <Button
          variant="secondary"
          size="small"
          onClick={() => goal.open("new")}
        >
          {t("editorGoalNew")}
        </Button>
      </div>
      {goal.value !== null ? (
        <GoalFlyout key={goal.value} goal={goal.value} close={goal.close} />
      ) : null}
      {leaveDialog}
    </div>
  );
}

/** One tab's own form with its own leave guard (see EditorWithFilter). */
function FormOfTab({ form }: { form: string }) {
  const t = useT("gallery.layers");
  const common = useT("common");
  const [text, setText] = useState("");
  const leaveDialog = useLeaveGuard(text !== "", common("leaveUnsaved"), {
    history: true,
  });
  return (
    <>
      <Field label={t("editorFormText", { form: form.toUpperCase() })}>
        <Textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          rows={2}
        />
      </Field>
      {leaveDialog}
    </>
  );
}

/**
 * A goal's flyout (see EditorWithFilter): Save keeps it open; a new
 * goal's first save moves the flyout to the goal it made, in place.
 */
function GoalFlyout({ goal, close }: { goal: string; close: () => void }) {
  const t = useT("gallery.layers");
  const url = useUrlState();
  const [name, setName] = useState("");
  return (
    <GuardedFlyout
      open
      onOpenChange={(next) => (next ? null : close())}
      dirty={name !== ""}
      onDiscardRequest={() => {}}
      closeLabel={t("close")}
      title={t("editorGoalTitle", { goal })}
      footer={
        <Button
          onClick={() => {
            setName("");
            if (goal === "new") url.set({ galleryGoal: "7" }, "replace");
          }}
        >
          {t("save")}
        </Button>
      }
    >
      <Field label={t("editorGoalName")}>
        <Input value={name} onChange={(event) => setName(event.target.value)} />
      </Field>
    </GuardedFlyout>
  );
}

/**
 * A menu opened by something else than its trigger (DropdownMenuContent
 * `anchor`): on the focused row, the context menu key or Shift+F10 opens
 * the row's menu beside the row, as the Studio's slide rows do; its
 * button opens it beside itself. Closing gives the focus back to the
 * control that had it.
 */
export function AnchoredMenu() {
  const t = useT("gallery.layers");
  const row = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<"trigger" | "row" | null>(null);
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <p className="m-0 text-ink-muted">{t("anchorHint")}</p>
      <div
        ref={row}
        tabIndex={0}
        role="group"
        aria-label={t("anchorRow")}
        data-testid="gallery-anchored-row"
        onKeyDown={(event) => {
          if (
            event.key === "ContextMenu" ||
            (event.shiftKey && event.key === "F10")
          ) {
            event.preventDefault();
            setMenu("row");
          }
        }}
        className="flex min-w-0 items-center justify-between gap-3 rounded-control bg-subtle py-1.5 ps-3.5 pe-1.5 text-sm text-ink outline-none focus-visible:focus-ring"
      >
        <span className="min-w-0">{t("anchorRow")}</span>
        <DropdownMenu
          open={menu !== null}
          onOpenChange={(next) => setMenu(next ? (menu ?? "trigger") : null)}
        >
          <DropdownMenuTrigger
            render={<IconButton icon="more" label={t("anchorMenu")} />}
          />
          <DropdownMenuContent
            align="start"
            anchor={menu === "row" ? row : undefined}
          >
            <DropdownMenuItem icon="pencil">{t("edit")}</DropdownMenuItem>
            <DropdownMenuItem icon="refresh">{t("sync")}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}
