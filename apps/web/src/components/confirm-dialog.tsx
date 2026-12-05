"use client";
import { useEffect, useId, useRef, useState } from "react";

/** What a confirmation asks: a title, the question, and its two answers. */
export interface Question {
  title: string;
  /** More about what happens, under the title. */
  text?: string;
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
  typeToConfirm?: { expected: string; label: string };
}

/**
 * Whether what was typed names the thing: the exact name, ignoring space
 * around it. An empty name never matches.
 */
export function typedNameMatches(typed: string, expected: string): boolean {
  const name = expected.trim();
  return name.length > 0 && typed.trim() === name;
}

/**
 * A confirmation in the app's own dialog instead of `window.confirm`
 * (#798): `ask(question)` opens it and settles true on confirm, false on
 * cancel (or Escape). Render `dialog` where the component renders.
 */
export function useConfirmation() {
  const [slot] = useState(answerSlot);
  const [shown, setShown] = useState<{
    question: Question;
    token: number;
  } | null>(null);
  // Gone with a question open (another slide, another widget): it is
  // answered "no", so whoever waits for it goes on (#1022).
  useEffect(() => () => slot.cancel(), [slot]);
  const ask = (question: Question) =>
    new Promise<boolean>((resolve) => {
      const token = slot.open(resolve);
      setShown({ question, token });
    });
  // A dialog answers only its own question: a click on one still shown
  // after another was asked neither answers nor closes the newer (#1022).
  const answer = (token: number, confirmed: boolean) => {
    if (!slot.answer(token, confirmed)) return;
    setShown((current) => (current?.token === token ? null : current));
  };
  const dialog = shown ? (
    <ConfirmDialog
      key={shown.token}
      question={shown.question}
      onConfirm={() => answer(shown.token, true)}
      onCancel={() => answer(shown.token, false)}
    />
  ) : null;
  return { ask, dialog };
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
 * Keeps a keyboard or clipboard event inside the dialog. A modal dialog
 * makes the page behind it inert for the pointer and the focus, but its
 * own events still bubble: without this, a page's shortcuts (the Studio's
 * Ctrl/Cmd+S, undo, widget paste) would act behind an open question. The
 * dialog's own handlers have run by then, and Escape, Enter and Tab are
 * the browser's doing, not a listener's.
 */
function contain(event: { stopPropagation(): void; nativeEvent: Event }) {
  event.stopPropagation();
  // React listens on the root; listeners added there after it, too.
  event.nativeEvent.stopImmediatePropagation();
}

/**
 * A modal question with confirm and cancel, like the publish dialog. The
 * browser's modal dialog keeps the focus inside and answers Escape with
 * cancel; the focus returns to where it was when the dialog goes. While it
 * is open, the page's keyboard shortcuts rest.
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
  const titleId = useId(),
    textId = useId(),
    inputId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const [typed, setTyped] = useState("");
  const { destructive, typeToConfirm } = question;
  const allowed =
    !typeToConfirm || typedNameMatches(typed, typeToConfirm.expected);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const opener =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    if (!element.open) element.showModal();
    // Where the focus starts: the name field, else cancel for a destructive
    // answer, else confirm.
    (input.current ?? (destructive ? cancel : confirm).current)?.focus();
    return () => {
      if (element.open) element.close();
      if (opener?.isConnected) opener.focus();
    };
    // Once, when the dialog opens.
  }, []);
  return (
    <dialog
      ref={dialog}
      className="studio-dialog confirm-dialog"
      aria-labelledby={titleId}
      aria-describedby={question.text ? textId : undefined}
      onKeyDown={contain}
      onKeyUp={contain}
      onCopy={contain}
      onCut={contain}
      onPaste={contain}
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
    >
      <h2 id={titleId}>{question.title}</h2>
      {question.text ? <p id={textId}>{question.text}</p> : null}
      {typeToConfirm ? (
        <div className="field">
          <label htmlFor={inputId}>{typeToConfirm.label}</label>
          <input
            id={inputId}
            ref={input}
            type="text"
            value={typed}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            onChange={(event) => setTyped(event.target.value)}
            onKeyDown={(event) => {
              // No <form> here: the dialog may sit inside one.
              if (event.key !== "Enter") return;
              event.preventDefault();
              if (allowed) onConfirm();
            }}
          />
        </div>
      ) : null}
      <div className="actions">
        <button
          ref={confirm}
          type="button"
          className={destructive ? "danger" : "primary"}
          disabled={!allowed}
          onClick={onConfirm}
        >
          {question.confirm}
        </button>
        <button ref={cancel} type="button" onClick={onCancel}>
          {question.cancel}
        </button>
      </div>
    </dialog>
  );
}
