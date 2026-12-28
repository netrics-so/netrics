"use client";
import { Button } from "@netrics/ui/components/button";
import { Checkbox } from "@netrics/ui/components/checkbox";
import { Field } from "@netrics/ui/components/field";
import { Input } from "@netrics/ui/components/input";
import { Modal } from "@netrics/ui/components/modal";
import { isComposing } from "@netrics/ui/lib/composing";
import { FOCUSABLE } from "@netrics/ui/lib/focusable";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";

/** What a confirmation asks: a title, the question, and its two answers. */
export interface Question {
  /** Text, or text with a `Verbatim` for a name to read exactly. */
  title: ReactNode;
  /**
   * More about what happens, under the title: text, or a sentence with a
   * value read exactly in it (an address as a `Verbatim`).
   */
  text?: ReactNode;
  confirm: string;
  cancel: string;
  /**
   * The answer loses or removes something: the confirm button is styled as
   * dangerous and the dialog opens with the focus on cancel, so Enter or
   * Space right after it opens never confirms.
   */
  destructive?: boolean;
  /**
   * Confirm stays disabled until the user typed `expected` (a name, for
   * something that cannot be brought back). `label` says what to type.
   */
  typeToConfirm?: { expected: string; label: ReactNode };
  /**
   * What the answer is about, shown under the text (the exact request a
   * read-only confirmation sends). Read-only content: no control in it
   * answers the question.
   */
  details?: ReactNode;
  /**
   * Confirm stays disabled until this statement is ticked ("This request
   * only reads data."); the dialog then opens on Cancel.
   */
  acknowledge?: string;
  /**
   * Where the focus goes once it is answered, read then: the control that
   * asked, when the opener the dialog saw is gone (a list that was closing
   * as it opened). Missing or gone: the dialog's opener, as before.
   */
  returnFocusTo?: RefObject<HTMLElement | null>;
}

/**
 * Whether what was typed names the thing: the exact name, ignoring space
 * around it. An empty name never matches.
 */
export function typedNameMatches(typed: string, expected: string): boolean {
  const name = expected.trim();
  return name.length > 0 && typed.trim() === name;
}

/*
 * The control last pressed, for every confirmation: Safari and Firefox on
 * macOS do not focus a pressed button, so a question asked by one has no
 * opener to give the focus back to. Read when a question is asked, and
 * only while nothing holds the focus. It may be an older press than the
 * one that asked (a question asked from the keyboard with the focus on
 * the page): the control pressed last is then where the focus goes back,
 * which is still nearer the person than the page. One listener for the
 * page, kept while any confirmation is mounted.
 */
let lastPressed: HTMLElement | null = null;
let watchers = 0;
function notePress(event: PointerEvent) {
  const target = event.target instanceof Element ? event.target : null;
  lastPressed = target?.closest<HTMLElement>(FOCUSABLE) ?? null;
}
function watchPresses(): () => void {
  if (watchers++ === 0)
    document.addEventListener("pointerdown", notePress, true);
  return () => {
    if (--watchers === 0) {
      document.removeEventListener("pointerdown", notePress, true);
      lastPressed = null;
    }
  };
}

/**
 * A confirmation in the app's own dialog instead of `window.confirm`
 * (#798): `ask(question)` opens it and settles true on confirm, false on
 * cancel (or Escape). Render `dialog` where the component renders.
 */
export function useConfirmation() {
  const [slot] = useState(answerSlot);
  // An answered question stays rendered, closed, so the dialog can animate
  // out; the next question replaces it (its own token is its key).
  const [shown, setShown] = useState<{
    question: Question;
    token: number;
    open: boolean;
  } | null>(null);
  // Gone with a question open (another slide, another widget): it is
  // answered "no", so whoever waits for it goes on (#1022).
  useEffect(() => () => slot.cancel(), [slot]);
  useEffect(watchPresses, []);
  const ask = useCallback(
    (question: Question) =>
      new Promise<boolean>((resolve) => {
        const token = slot.open(resolve);
        const active = document.activeElement;
        const opener =
          question.returnFocusTo === undefined &&
          (!active || active === document.body) &&
          lastPressed?.isConnected
            ? { current: lastPressed }
            : null;
        setShown({
          question: opener ? { ...question, returnFocusTo: opener } : question,
          token,
          open: true,
        });
      }),
    [slot],
  );
  // A dialog answers only its own question: a click on one still shown
  // after another was asked neither answers nor closes the newer (#1022).
  const answer = useCallback(
    (token: number, confirmed: boolean) => {
      if (!slot.answer(token, confirmed)) return;
      setShown((current) =>
        current?.token === token ? { ...current, open: false } : current,
      );
    },
    [slot],
  );
  const dialog = useMemo(
    () =>
      shown ? (
        <ConfirmModal
          key={shown.token}
          open={shown.open}
          question={shown.question}
          onConfirm={() => answer(shown.token, true)}
          onCancel={() => answer(shown.token, false)}
        />
      ) : null,
    [shown, answer],
  );
  // One object while nothing in it changes (a caller's memo may hold it).
  return useMemo(() => ({ ask, dialog }), [ask, dialog]);
}

/**
 * The answer a confirmation owes: one question at a time, each with its
 * token. A second question answers the first one with "no", and so does
 * `cancel` (the dialog's owner gone), so a question never stays
 * unanswered. An answer counts only for the question it was given for
 * (its token): a stale one changes nothing (#1022).
 */
export function answerSlot() {
  let waiting: { token: number; resolve: (confirmed: boolean) => void } | null =
    null;
  let tokens = 0;
  const settle = (confirmed: boolean) => {
    const open = waiting;
    waiting = null;
    open?.resolve(confirmed);
  };
  return {
    /** Opens a question; its token. */
    open(resolve: (confirmed: boolean) => void): number {
      settle(false);
      tokens += 1;
      waiting = { token: tokens, resolve };
      return tokens;
    },
    /** Answers question `token`; false when it is not the open one. */
    answer(token: number, confirmed: boolean): boolean {
      if (waiting?.token !== token) return false;
      settle(confirmed);
      return true;
    },
    cancel: () => settle(false),
  };
}

/**
 * A modal question with confirm and cancel, on the Modal of @netrics/ui
 * (ADR 0033). The Modal keeps the focus inside, answers Escape and a
 * press outside with cancel, returns the focus to where it was, and keeps
 * its keys from the page's shortcuts (the Studio's Ctrl/Cmd+S, undo and
 * widget paste rest while it is open). A destructive question is an alert
 * dialog that starts on Cancel, so Enter or Space right after it opens
 * never confirms; with a name to type it starts in the name field, and
 * confirm stays disabled until the name matches. With a statement to
 * acknowledge it starts on Cancel, and confirm stays disabled until the
 * statement is ticked.
 */
export function ConfirmDialog({
  question,
  onConfirm,
  onCancel,
}: {
  question: Question;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <ConfirmModal
      open
      question={question}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}

function ConfirmModal({
  open,
  question,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  question: Question;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const [typed, setTyped] = useState("");
  const [acknowledged, setAcknowledged] = useState(false);
  const { destructive, typeToConfirm, details, acknowledge } = question;
  const allowed =
    (!typeToConfirm || typedNameMatches(typed, typeToConfirm.expected)) &&
    (!acknowledge || acknowledged);
  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next) onCancel();
      }}
      title={question.title}
      description={question.text}
      tone={destructive ? "danger" : "default"}
      icon={destructive ? "warning" : undefined}
      {...(question.returnFocusTo
        ? { returnFocusTo: question.returnFocusTo }
        : {})}
      // Where the focus starts: the name field, else cancel for a
      // destructive answer, else confirm.
      initialFocus={
        typeToConfirm ? input : destructive || acknowledge ? cancel : confirm
      }
      footer={
        <>
          <Button ref={cancel} variant="secondary" onClick={onCancel}>
            {question.cancel}
          </Button>
          <Button
            ref={confirm}
            variant={destructive ? "danger" : "primary"}
            disabled={!allowed}
            onClick={onConfirm}
          >
            {question.confirm}
          </Button>
        </>
      }
    >
      {details}
      {acknowledge ? (
        <Checkbox
          label={acknowledge}
          checked={acknowledged}
          onCheckedChange={setAcknowledged}
        />
      ) : null}
      {typeToConfirm ? (
        <Field label={typeToConfirm.label}>
          <Input
            ref={input}
            type="text"
            value={typed}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            onChange={(event) => setTyped(event.target.value)}
            onKeyDown={(event) => {
              // No <form> here: the dialog may sit inside one. An Enter
              // that ends an input method's composition is not a confirm.
              if (event.key !== "Enter" || isComposing(event.nativeEvent))
                return;
              event.preventDefault();
              if (allowed) onConfirm();
            }}
          />
        </Field>
      ) : null}
    </Modal>
  );
}
