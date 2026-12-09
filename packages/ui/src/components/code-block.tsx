"use client";

import { useEffect, useRef, useState } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

import { Button } from "./button";

/** How long the button says "copied" before it offers to copy again. */
const COPIED_MS = 2000;

const HEIGHTS = {
  small: "max-h-48",
  large: "max-h-96",
  none: "",
} as const;

export type CodeBlockProps = {
  /** The text shown, exactly as given (indentation and line breaks kept). */
  code: string;
  /** What the code is ("Event payload", "Public key"); names the region. */
  label: string;
  /** The copy button's text. */
  copyLabel: string;
  /** The button's text, and the announcement, after a copy. */
  copiedLabel: string;
  /** Height before it scrolls: small 12 rem, large 24 rem (default), none. */
  maxHeight?: "small" | "large" | "none";
  /** After the code reached the clipboard. */
  onCopy?: () => void;
  /** Layout only, never the look. */
  className?: string;
} & NativeAttributes;

/*
 * Read-only code or JSON with a copy button. A head row names it (the
 * label) and holds the button; under it the code, monospace on the
 * quieter ground, never wrapped: a long line scrolls sideways inside the
 * block, which never grows past its container. The scrolling <pre> is a
 * focusable region (arrow keys scroll it), named by the label.
 *
 * Copy: navigator.clipboard.writeText. Only when it succeeds does the
 * button say copiedLabel (announced politely), for two seconds. Refused
 * or missing (an insecure context, an old browser), the code is selected
 * instead, so the system's copy shortcut works, and nothing claims a copy.
 */
export function CodeBlock({
  code,
  label,
  copyLabel,
  copiedLabel,
  maxHeight = "large",
  onCopy,
  className,
  ...native
}: CodeBlockProps) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const codeRef = useRef<HTMLElement>(null);
  const preRef = useRef<HTMLPreElement>(null);

  useEffect(() => () => clearTimeout(timer.current), []);

  function selectCode() {
    const element = codeRef.current;
    const selection = element ? window.getSelection() : null;
    if (!element || !selection) return;
    selection.selectAllChildren(element);
    preRef.current?.focus({ preventScroll: true });
  }

  async function copy() {
    clearTimeout(timer.current);
    setCopied(false);
    try {
      if (!navigator.clipboard?.writeText) throw new Error("no clipboard");
      await navigator.clipboard.writeText(code);
    } catch {
      selectCode();
      return;
    }
    setCopied(true);
    onCopy?.();
    timer.current = setTimeout(() => setCopied(false), COPIED_MS);
  }

  return (
    <div
      {...native}
      data-slot="code-block"
      className={cn(
        "flex max-w-full min-w-0 flex-col rounded-control bg-subtle ring-1 ring-line ring-inset",
        className,
      )}
    >
      <div className="flex min-w-0 items-center justify-between gap-3 border-b border-line-soft py-1 ps-4 pe-1">
        <span className="min-w-0 truncate text-[13px] leading-5 font-[560] text-ink-muted">
          {label}
        </span>
        <Button
          variant="ghost"
          size="small"
          icon={copied ? "check" : "copy"}
          onClick={copy}
          className="shrink-0"
        >
          {copied ? copiedLabel : copyLabel}
        </Button>
      </div>
      <pre
        ref={preRef}
        role="region"
        aria-label={label}
        tabIndex={0}
        data-slot="code-block-pre"
        className={cn(
          "m-0 min-w-0 overflow-auto rounded-b-control px-4 py-3 font-mono text-[13px] leading-5 whitespace-pre text-ink",
          "outline-none focus-visible:focus-ring focus-visible:outline-offset-[-2px]",
          HEIGHTS[maxHeight],
        )}
      >
        <code ref={codeRef}>{code}</code>
      </pre>
      <span aria-live="polite" className="sr-only">
        {copied ? copiedLabel : ""}
      </span>
    </div>
  );
}
